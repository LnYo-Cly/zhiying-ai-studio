package io.github.lnyocly.zhiying.api.operations.dto;

/** 公开匿名上报请求；只有粗粒度路由分组，服务端仍会白名单归一化。 */
public record PageViewRequestDTO(String routeGroup) {
}
