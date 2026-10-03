#!/usr/bin/env bash
# =============================================================================
# W5 CI 冒烟：在 CI runner 上真跑 deploy/api-worker/docker-compose.yml 的启动拓扑。
#
# 做（只用一次性本地依赖，不碰任何真实 DB/Redis/S3/provider）：
#   1. docker compose config（插值 + schema 校验）与镜像构建；
#   2. 只起 api：servlet 在监听、generation/composer 作业关闭、API 能响应；
#   3. 再起 worker：非 Web（容器内 0 个 LISTEN 套接字）、generation + composer 均开启；
#   4. 两个进程都活着、共用同一套一次性 DB/Redis、容器内实际生效的环境绑定；
#   5. 资源上限（mem_limit/shm_size/JAVA_OPTS）的实际生效值 + 启动内存观测。
#
# 不做（明确不在本冒烟范围）：真实生成调用、多副本抢占、SSE 验收、真实对象存储与
# SMTP。资源上限只是启动冒烟值，不是生产容量结论。
#
# 用法：bash deploy/api-worker/ci-smoke.sh   （需要 docker + docker compose v2）
# 前置：backend/zhiying-backend-app/target/zhiying-backend-app.jar 已构建。
# 证据：${CI_SMOKE_OUT:-<repo>/tmp/w5-container-smoke}/（成功或失败都会留）。
# =============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
OUT_DIR="${CI_SMOKE_OUT:-$REPO_ROOT/tmp/w5-container-smoke}"
BASE_FILE="$SCRIPT_DIR/docker-compose.yml"
CI_FILE="$SCRIPT_DIR/docker-compose.ci.yml"
JAR="$REPO_ROOT/backend/zhiying-backend-app/target/zhiying-backend-app.jar"

PROJECT="zhiying-w5-smoke"
API_PORT=18080
TEST_MEM_LIMIT=1073741824   # 1g
TEST_SHM_SIZE=67108864      # 64m

# ---- 一次性依赖：测试常量，不是密钥；全部指向 compose 服务名 ----
export SPRING_DATASOURCE_URL="jdbc:postgresql://postgres:5432/zhiying"
export SPRING_DATASOURCE_USERNAME="zhiying"
export SPRING_DATASOURCE_PASSWORD="zhiying_ci"
export SPRING_DATA_REDIS_HOST="redis"
export SPRING_DATA_REDIS_PORT="6379"
export SPRING_DATA_REDIS_DATABASE="0"
export SPRING_DATA_REDIS_PASSWORD=""
export SPRING_DATA_REDIS_TIMEOUT="6s"
export ZY_PROVIDER_MASTER_KEY="ci-smoke-only-master-key-not-a-secret"
export ZY_STORAGE_S3_ENDPOINT="http://127.0.0.1:9000"   # 容器内无监听：只满足非空启动校验
export ZY_STORAGE_S3_BUCKET="ci-smoke-bucket"
export ZY_STORAGE_S3_REGION="us-east-1"
export ZY_STORAGE_S3_ACCESS_KEY="ci-smoke-access-key"
export ZY_STORAGE_S3_SECRET_KEY="ci-smoke-secret-key"
export ZY_STORAGE_S3_PATH_STYLE_ACCESS="true"
export ZY_ASSET_DELIVERY_SIGNING_KEY="ci-smoke-signing-key"
export ZY_BACKEND_IMAGE="zhiying-backend:ci-smoke"
export ZY_API_PORT="$API_PORT"

COMPOSE=(docker compose --project-name "$PROJECT" -f "$BASE_FILE" -f "$CI_FILE")

step() { echo; echo "== $*"; }
ok() { echo "ASSERT PASS: $*"; }
fail() { echo "ASSERT FAIL: $*"; exit 1; }

# ---- 容器内观测（不依赖镜像里有没有 curl/ss/jcmd）----
thread_names() {
  "${COMPOSE[@]}" exec -T "$1" sh -c 'for p in /proc/[0-9]*; do [ "$(cat "$p/comm" 2>/dev/null)" = java ] || continue; for t in "$p"/task/*; do cat "$t/comm" 2>/dev/null; done; exit 0; done'
}
proc_environ() {
  "${COMPOSE[@]}" exec -T "$1" sh -c 'for p in /proc/[0-9]*; do [ "$(cat "$p/comm" 2>/dev/null)" = java ] || continue; tr "\0" "\n" < "$p/environ"; exit 0; done'
}
proc_cmdline() {
  "${COMPOSE[@]}" exec -T "$1" sh -c 'for p in /proc/[0-9]*; do [ "$(cat "$p/comm" 2>/dev/null)" = java ] || continue; tr "\0" " " < "$p/cmdline"; echo; exit 0; done'
}
proc_vmrss() {
  "${COMPOSE[@]}" exec -T "$1" sh -c 'for p in /proc/[0-9]*; do [ "$(cat "$p/comm" 2>/dev/null)" = java ] || continue; grep -m1 "^VmRSS:" "$p/status" | cut -f2; exit 0; done'
}
listen_raw() { "${COMPOSE[@]}" exec -T "$1" cat /proc/net/tcp /proc/net/tcp6; }
project_containers() { docker ps -aq --filter "label=com.docker.compose.project=$PROJECT"; }

# Drain streamed output: grep -q can SIGPIPE docker exec under pipefail.
has_thread() { thread_names "$1" | grep -- "$2" > /dev/null; }
api_ready() { curl -fsS -o /dev/null "http://127.0.0.1:${API_PORT}/actuator/info"; }
worker_started() { "${COMPOSE[@]}" logs --no-color worker 2>/dev/null | grep "Started ZhiyingBackendApplication" > /dev/null; }

wait_for() {
  local service="$1" label="$2" timeout="$3"; shift 3
  local waited=0
  while ! "$@" >/dev/null 2>&1; do
    local id state
    id="$("${COMPOSE[@]}" ps -aq "$service")"
    state="$(docker inspect -f '{{.State.Status}}' "$id")"
    if [[ "$state" == exited || "$state" == dead ]]; then
      echo "$service exited while waiting for $label"
      return 1
    fi
    if [ "$waited" -ge "$timeout" ]; then
      echo "TIMEOUT: 等待 $label 超过 ${timeout}s"
      return 1
    fi
    sleep 5
    waited=$((waited + 5))
    if [ $((waited % 30)) -eq 0 ]; then echo "  ... 仍在等待 $label (${waited}s)"; fi
  done
  echo "  就绪：$label (${waited}s)"
}

inspect_line() {
  local svc="$1" id
  id="$("${COMPOSE[@]}" ps -aq "$svc" | head -n1)"
  if [ -z "$id" ]; then echo "$svc: (no container)"; return 0; fi
  docker inspect -f '{{.Name}} State={{.State.Status}} Running={{.State.Running}} ExitCode={{.State.ExitCode}} RestartCount={{.RestartCount}} Memory={{.HostConfig.Memory}} ShmSize={{.HostConfig.ShmSize}}' "$id"
}

collect() {
  {
    echo "### docker compose ps"
    "${COMPOSE[@]}" ps -a || true
    echo
    echo "### docker inspect（状态/退出码/重启次数/资源上限）"
    for svc in api worker postgres redis; do inspect_line "$svc" || true; done
    echo
    echo "### 容器内实际生效环境（java 进程 /proc/<pid>/environ）"
    for svc in api worker; do
      echo "-- $svc"
      proc_environ "$svc" 2>/dev/null | sort || true
    done
    echo
    echo "### 容器内 java argv"
    for svc in api worker; do
      echo "-- $svc"
      proc_cmdline "$svc" 2>/dev/null || true
    done
    echo
    echo "### 容器内 LISTEN 套接字（/proc/net/tcp state 0A，local_address）"
    for svc in api worker; do
      echo "-- $svc"
      listen_raw "$svc" 2>/dev/null | awk '$4 == "0A" { print $2 }' || true
    done
    echo
    echo "### 容器内线程名（/proc/<pid>/task/*/comm）"
    for svc in api worker; do
      echo "-- $svc"
      thread_names "$svc" 2>/dev/null | sort -u || true
    done
    echo
    echo "### docker stats --no-stream（启动内存观测，非生产容量结论）"
    local ids
    ids="$(project_containers)"
    if [ -n "$ids" ]; then docker stats --no-stream $ids || true; fi
    echo
    echo "### VmRSS（kB）"
    for svc in api worker; do echo "$svc=$(proc_vmrss "$svc" 2>/dev/null || echo n/a)"; done
    echo
    echo "### docker compose logs"
    "${COMPOSE[@]}" logs --no-color || true
  } > "$OUT_DIR/inspect-and-logs.txt" 2>&1
}

cleanup() {
  local status=$?
  set +e
  if [ "$status" -ne 0 ]; then
    echo "SMOKE FAILED (exit $status)：证据见 $OUT_DIR/inspect-and-logs.txt"
    collect
  fi
  "${COMPOSE[@]}" down -v --remove-orphans > "$OUT_DIR/compose-down.log" 2>&1
  exit "$status"
}
trap cleanup EXIT

mkdir -p "$OUT_DIR"
env | grep -E "^(SPRING_|ZY_)" | sort > "$OUT_DIR/ci-env.txt" || true
{
  echo "repo=$REPO_ROOT"
  echo "compose=$BASE_FILE + $CI_FILE"
  echo "api_port=$API_PORT"
  echo "test_mem_limit=$TEST_MEM_LIMIT test_shm_size=$TEST_SHM_SIZE"
} > "$OUT_DIR/summary.txt"

if [ ! -f "$JAR" ]; then
  fail "缺少 $JAR；先跑 mvn -B -ntp package -DskipTests -f backend/pom.xml -pl zhiying-backend-app -am"
fi

step "1/5 docker compose config（插值 + schema）"
if ! "${COMPOSE[@]}" config > "$OUT_DIR/compose-config.yml" 2> "$OUT_DIR/compose-config.err"; then
  cat "$OUT_DIR/compose-config.err" >&2
  fail "compose config 失败（多为 \${VAR:?} 未设或 YAML 不合法）"
fi
"${COMPOSE[@]}" config --services | sort > "$OUT_DIR/compose-services.txt"
if ! grep -qx "worker" "$OUT_DIR/compose-services.txt"; then fail "compose 服务集合缺少 worker"; fi
ok "compose config 通过；服务：$(tr '\n' ' ' < "$OUT_DIR/compose-services.txt")"

step "2/5 构建镜像（复用 backend/zhiying-backend-app/Dockerfile）"
"${COMPOSE[@]}" build api 2>&1 | tee "$OUT_DIR/build.log"
ok "镜像构建成功：$ZY_BACKEND_IMAGE"

step "3/5 只起 api（generation + composer 关闭）"
"${COMPOSE[@]}" up -d postgres redis
"${COMPOSE[@]}" up -d api
if ! wait_for api "api /actuator/info" 240 api_ready; then fail "api 启动失败，见容器日志"; fi
ok "api servlet 响应 GET /actuator/info (HTTP 200)"

api_id="$("${COMPOSE[@]}" ps -q api | head -n1)"
if [ -z "$api_id" ]; then fail "找不到 api 容器"; fi

api_mem="$(docker inspect -f '{{.HostConfig.Memory}}' "$api_id")"
api_shm="$(docker inspect -f '{{.HostConfig.ShmSize}}' "$api_id")"
if [ "$api_mem" != "$TEST_MEM_LIMIT" ]; then fail "api mem_limit 未生效：$api_mem != $TEST_MEM_LIMIT"; fi
if [ "$api_shm" != "$TEST_SHM_SIZE" ]; then fail "api shm_size 未生效：$api_shm != $TEST_SHM_SIZE"; fi
ok "api cgroup 上限生效：Memory=$api_mem ShmSize=$api_shm（启动冒烟值，非生产容量）"

api_cmdline="$(proc_cmdline api || true)"
printf '%s\n' "$api_cmdline" > "$OUT_DIR/api-cmdline.txt"
if ! printf '%s\n' "$api_cmdline" | grep -q -- "-XX:MaxRAMPercentage=50"; then
  fail "api java argv 里没有 JAVA_OPTS 的 -XX:MaxRAMPercentage=50：$api_cmdline"
fi
if ! printf '%s\n' "$api_cmdline" | grep -q -- "/zhiying-backend-app.jar"; then
  fail "api java argv 里没有应用 jar：$api_cmdline"
fi
ok "api java argv：JAVA_OPTS(-XX:MaxRAMPercentage=50) 已注入，jar 为入口"

api_env="$(proc_environ api || true)"
printf '%s\n' "$api_env" | sort > "$OUT_DIR/api-environ.txt"
for kv in \
  "SPRING_MAIN_WEB_APPLICATION_TYPE=servlet" \
  "ZY_GEN_WORKER_ENABLED=false" \
  "ZHIYING_COMPOSER_WORKER_ENABLED=false" \
  "SPRING_DATASOURCE_URL=jdbc:postgresql://postgres:5432/zhiying" \
  "SPRING_DATA_REDIS_HOST=redis"; do
  if ! grep -qx -- "$kv" "$OUT_DIR/api-environ.txt"; then fail "api 容器环境不符：$kv"; fi
done
ok "api 环境绑定：servlet + 两个作业开关 false + 一次性 DB/Redis"

thread_names api 2>/dev/null | sort -u > "$OUT_DIR/api-threads.txt" || true
if ! grep -q "http-nio-8080" "$OUT_DIR/api-threads.txt"; then fail "api 没有 Tomcat 线程 http-nio-8080（servlet 未起）"; fi
if grep -q "generation-job-" "$OUT_DIR/api-threads.txt"; then fail "api 出现 generation-job-* 消费线程（角色开关未生效）"; fi
ok "api 线程：有 http-nio-8080，无 generation-job-*"

listen_raw api > "$OUT_DIR/api-net-tcp.txt" 2>/dev/null || true
api_listen="$(awk '$4 == "0A" { print $2 }' "$OUT_DIR/api-net-tcp.txt" | sort -u)"
if ! printf '%s\n' "$api_listen" | grep -q ":1F90$"; then
  fail "api 容器内没有 8080(1F90) 的 LISTEN 套接字：$(printf '%s ' $api_listen)"
fi
ok "api 容器内监听 8080(1F90)：$(printf '%s ' $api_listen)"

health_code="$(curl -sS -o "$OUT_DIR/health.json" -w '%{http_code}' "http://127.0.0.1:${API_PORT}/actuator/health" || true)"
printf '%s\n' "$health_code" > "$OUT_DIR/health.code"
if python3 - "$OUT_DIR/health.json" > "$OUT_DIR/health-components.txt" 2>&1 <<'PY'
import json, sys
with open(sys.argv[1], encoding="utf-8") as fh:
    body = json.load(fh)
comps = body.get("components", {})
print("overall=%s" % body.get("status"))
for name in sorted(comps):
    print("%s=%s" % (name, comps[name].get("status")))
assert comps.get("db", {}).get("status") == "UP", "db component not UP"
assert comps.get("redis", {}).get("status") == "UP", "redis component not UP"
assert comps.get("storage", {}).get("status") == "DOWN", "storage component not DOWN"
assert "mail" not in comps, "mail health component still present"
PY
then
  ok "api /actuator/health 组件：$(tr '\n' ' ' < "$OUT_DIR/health-components.txt")（HTTP $health_code；storage 预期 DOWN）"
else
  cat "$OUT_DIR/health-components.txt" >&2
  fail "api 健康组件不满足（需要 db/redis=UP、storage=DOWN、无 mail）"
fi

portal_code="$(curl -sS -o "$OUT_DIR/portal-summary.json" -w '%{http_code}' "http://127.0.0.1:${API_PORT}/api/v1/portal/summary" || true)"
printf '%s\n' "$portal_code" > "$OUT_DIR/portal-summary.code"
echo "  记录（不断言）：GET /api/v1/portal/summary -> HTTP $portal_code"

step "4/5 起 worker（非 Web + generation/composer 开启）"
"${COMPOSE[@]}" up -d worker
if ! wait_for worker "worker 启动完成" 240 worker_started; then fail "worker 启动失败，见容器日志"; fi
if ! wait_for worker "worker generation-job-consumer 线程" 60 has_thread worker "generation-job-"; then
  fail "worker 没有 generation-job-* 消费线程：本 revision 可能未包含 W4a（ZY_GEN_WORKER_ENABLED 未生效）；本冒烟面向 W4a+W5 合并分支"
fi
ok "worker 已启动且 generation worker 消费线程在跑"

sleep 6   # 覆盖至少 3 个 composer tick 窗口（zhiying.composer.worker.interval-ms 默认 1000）
"${COMPOSE[@]}" logs --no-color api > "$OUT_DIR/api.log" 2>&1
"${COMPOSE[@]}" logs --no-color worker > "$OUT_DIR/worker.log" 2>&1

# DEBUG SQL goes to the file appender; the console filters it out.
"${COMPOSE[@]}" exec -T worker cat /data/log/log_info.log > "$OUT_DIR/worker-filelog.txt"
"${COMPOSE[@]}" exec -T api cat /data/log/log_info.log > "$OUT_DIR/api-filelog.txt"
if grep -q "Preparing: update composer_submission" "$OUT_DIR/worker-filelog.txt"; then
  ok "worker 文件日志出现 composer SQL（composer 作业开启）"
else
  fail "worker 文件日志没有 composer SQL（composer 作业可能未开启）"
fi
if grep -q "Preparing: update composer_submission" "$OUT_DIR/api-filelog.txt"; then
  fail "api 文件日志出现 composer SQL（composer 作业没有被关闭）"
fi
ok "api 文件日志没有 composer SQL（composer 作业关闭）"

if grep -q "queue take failed" "$OUT_DIR/worker.log"; then
  fail "worker 取队列失败（一次性 Redis 绑定不正确）"
fi
ok "worker 无 queue take failed（Redis 队列可用）"

worker_env="$(proc_environ worker || true)"
printf '%s\n' "$worker_env" | sort > "$OUT_DIR/worker-environ.txt"
for kv in \
  "SPRING_MAIN_WEB_APPLICATION_TYPE=none" \
  "ZY_GEN_WORKER_ENABLED=true" \
  "ZHIYING_COMPOSER_WORKER_ENABLED=true" \
  "SPRING_DATASOURCE_URL=jdbc:postgresql://postgres:5432/zhiying" \
  "SPRING_DATA_REDIS_HOST=redis"; do
  if ! grep -qx -- "$kv" "$OUT_DIR/worker-environ.txt"; then fail "worker 容器环境不符：$kv"; fi
done
ok "worker 环境绑定：web-application-type=none + 两个作业开关 true + 一次性 DB/Redis"

shared_keys="^(SPRING_DATASOURCE_URL|SPRING_DATA_REDIS_HOST|SPRING_DATA_REDIS_PORT|SPRING_DATA_REDIS_DATABASE|ZY_PROVIDER_MASTER_KEY|ZY_STORAGE_S3_ENDPOINT|ZY_STORAGE_S3_BUCKET|ZY_ASSET_DELIVERY_SIGNING_KEY)="
if diff <(grep -E "$shared_keys" "$OUT_DIR/api-environ.txt") <(grep -E "$shared_keys" "$OUT_DIR/worker-environ.txt") > "$OUT_DIR/shared-env.diff"; then
  ok "api 与 worker 共享同一套一次性 DB/Redis/存储/签名配置"
else
  cat "$OUT_DIR/shared-env.diff" >&2
  fail "api 与 worker 的共享依赖配置不一致"
fi

thread_names worker 2>/dev/null | sort -u > "$OUT_DIR/worker-threads.txt" || true
if grep -q "http-nio-8080" "$OUT_DIR/worker-threads.txt"; then fail "worker 出现 Tomcat 线程 http-nio-8080（应为非 Web）"; fi
ok "worker 无线程 http-nio-8080（非 Web）"

listen_raw worker > "$OUT_DIR/worker-net-tcp.txt"
if [ ! -s "$OUT_DIR/worker-net-tcp.txt" ]; then fail "无法读取 worker 的监听端口"; fi
# Docker's embedded DNS owns 127.0.0.11; its internal TCP port can vary.
worker_listen="$(awk '$4 == "0A" && $2 !~ /^0B00007F:/ { print $2 }' "$OUT_DIR/worker-net-tcp.txt" | sort -u)"
if [ -n "$worker_listen" ]; then
  fail "worker 容器内出现非 Docker DNS 的 LISTEN 套接字：$(printf '%s ' $worker_listen)"
fi
ok "worker 容器内无应用 LISTEN 套接字（排除 Docker DNS）"

worker_id="$("${COMPOSE[@]}" ps -q worker | head -n1)"
if [ -z "$worker_id" ]; then fail "找不到 worker 容器"; fi
worker_mem="$(docker inspect -f '{{.HostConfig.Memory}}' "$worker_id")"
worker_shm="$(docker inspect -f '{{.HostConfig.ShmSize}}' "$worker_id")"
if [ "$worker_mem" != "$TEST_MEM_LIMIT" ]; then fail "worker mem_limit 未生效：$worker_mem"; fi
if [ "$worker_shm" != "$TEST_SHM_SIZE" ]; then fail "worker shm_size 未生效：$worker_shm"; fi
worker_cmdline="$(proc_cmdline worker || true)"
printf '%s\n' "$worker_cmdline" > "$OUT_DIR/worker-cmdline.txt"
if ! printf '%s\n' "$worker_cmdline" | grep -q -- "-XX:MaxRAMPercentage=50"; then
  fail "worker java argv 里没有 JAVA_OPTS：$worker_cmdline"
fi
if ! printf '%s\n' "$worker_cmdline" | grep -q -- "/zhiying-backend-app.jar"; then
  fail "worker java argv 里没有应用 jar：$worker_cmdline"
fi
ok "worker cgroup 上限与 JAVA_OPTS 生效（Memory=$worker_mem ShmSize=$worker_shm）"

step "5/5 两个进程存活 + 启动内存观测"
for svc in api worker; do
  id="$("${COMPOSE[@]}" ps -q "$svc" | head -n1)"
  if [ -z "$id" ]; then fail "$svc 容器不存在（未起或已退出）"; fi
  running="$(docker inspect -f '{{.State.Running}}' "$id")"
  restarts="$(docker inspect -f '{{.RestartCount}}' "$id")"
  if [ "$running" != "true" ]; then fail "$svc 进程不在运行"; fi
  if [ "$restarts" != "0" ]; then fail "$svc 发生重启（RestartCount=$restarts），启动不稳定"; fi
done
ok "api 与 worker 都存活且 0 次重启"

{
  echo "### docker stats --no-stream（启动内存观测，非生产容量结论）"
  ids="$(project_containers)"
  if [ -n "$ids" ]; then docker stats --no-stream $ids || true; fi
  echo
  echo "### VmRSS（kB）"
  for svc in api worker; do echo "$svc=$(proc_vmrss "$svc" 2>/dev/null || echo n/a)"; done
} | tee "$OUT_DIR/memory.txt"

collect
echo
echo "SMOKE OK: $(tr '\n' ' ' < "$OUT_DIR/summary.txt")"
echo "证据目录：$OUT_DIR"
