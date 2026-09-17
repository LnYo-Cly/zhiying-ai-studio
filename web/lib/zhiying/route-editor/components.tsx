/**
 * 知影角色路线编辑器 - React组件
 * P0-角色路线编辑系统研究与设计
 * 团队A - 基础架构组
 *
 * 参考character-panel架构，保持一致的UI/UX模式
 */

"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import type {
  Route,
  RoutePoint,
  InterpolationType,
} from "./types";
import {
  createEmptyRoute,
  createRoutePoint,
  addRoutePoint,
  removeRoutePoint,
  normalizeRoute,
  validateRoute,
  positionToString,
  stringToPosition,
} from "./utils";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

// 样式类 (复用现有面板样式)
const inputClass =
  "w-full bg-[#202225] border border-[#303237] rounded-md text-xs text-[#e0e1e4] focus:border-[#565b64] outline-none";
const labelClass = "text-[10px] font-semibold text-[#9ca0a8]";
const buttonClass =
  "rounded-md border border-[#35383e] px-3 py-1.5 text-xs text-[#858a93] transition hover:bg-surface-hover hover:text-ink";

/**
 * 路线编辑器组件属性
 */
export interface RouteEditorProps {
  /** 关联角色ID */
  characterId: string;
  /** 初始路线数据 (可选) */
  initialRoute?: Route;
  /** 路线变更回调 */
  onRouteChange?: (route: Route) => void;
  /** 保留已有外层调用兼容性 */
  showPreview?: boolean;
}

function getRouteForCharacter(characterId: string, initialRoute?: Route): Route {
  return initialRoute?.characterId === characterId
    ? normalizeRoute(initialRoute)
    : createEmptyRoute(characterId);
}

/**
 * 路线点编辑器组件
 * 单个路线点的编辑界面
 */
interface RoutePointEditorProps {
  point: RoutePoint;
  index: number;
  isSelected: boolean;
  onUpdate: (point: RoutePoint) => void;
  onSelect: () => void;
  onDelete: () => void;
}

function RoutePointEditor({
  point,
  index,
  isSelected,
  onUpdate,
  onSelect,
  onDelete,
}: RoutePointEditorProps) {
  const [position, setPosition] = useState(positionToString(point.position));

  useEffect(() => {
    setPosition(positionToString(point.position));
  }, [point]);

  const handlePositionChange = (value: string) => {
    setPosition(value);
    const newPos = stringToPosition(value);
    if (newPos) {
      onUpdate({ ...point, position: newPos });
    }
  };

  return (
    <div
      className={`flex flex-wrap items-center gap-2 rounded-md border p-2 ${
        isSelected ? "border-[#565b64] bg-[#2a2c30]" : "border-[#303237] bg-[#191b1e]"
      }`}
    >
      {/* 序号 */}
      <button
        type="button"
        className="flex size-6 items-center justify-center rounded bg-[#303237] text-[10px] text-[#9ca0a8]"
        onClick={onSelect}
      >
        {index + 1}
      </button>

      {/* 位置输入 */}
      <input
        type="text"
        className={`${inputClass} min-w-28 flex-1 px-2 py-1`}
        placeholder="x, y, z"
        value={position}
        onChange={(e) => handlePositionChange(e.target.value)}
        onBlur={() => setPosition(positionToString(point.position))}
        aria-label="3D 坐标"
      />

      {/* 时间比例 */}
      <label className="flex items-center gap-1 text-[10px] text-[#9ca0a8]">
        t
        <input
          type="number"
          min="0"
          max="1"
          step="0.01"
          value={point.timestamp ?? 0}
          onChange={(e) => {
            const timestamp = e.currentTarget.valueAsNumber;
            if (Number.isFinite(timestamp)) {
              onUpdate({ ...point, timestamp });
            }
          }}
          className={`${inputClass} w-16 px-2 py-1`}
          aria-label={`路线点 ${index + 1} 的时间比例`}
        />
      </label>

      <label className="flex min-w-28 flex-1 items-center gap-1 text-[10px] text-[#9ca0a8]">
        姿态
        <input
          type="text"
          className={`${inputClass} min-w-0 flex-1 px-2 py-1`}
          placeholder="walk"
          value={point.poseId ?? ""}
          onChange={(event) => {
            const poseId = event.currentTarget.value.trim();
            onUpdate({ ...point, poseId: poseId || undefined });
          }}
          aria-label={`路线点 ${index + 1} 的姿态 ID`}
        />
      </label>

      {/* 删除按钮 */}
      <button
        type="button"
        className="flex size-6 items-center justify-center rounded text-[10px] text-[#ef5350] hover:bg-[#ef5350]/20"
        onClick={onDelete}
      >
        ×
      </button>
    </div>
  );
}

/**
 * 路线编辑器主组件
 */
export function RouteEditor({
  characterId,
  initialRoute,
  onRouteChange,
}: RouteEditorProps) {
  const [route, setRoute] = useState<Route>(() =>
    getRouteForCharacter(characterId, initialRoute)
  );
  const [selectedPointIndex, setSelectedPointIndex] = useState<number | null>(
    null
  );
  const [validationResult, setValidationResult] = useState<{
    isValid: boolean;
    errors: string[];
  }>({ isValid: true, errors: [] });

  const inputRef = useRef({ characterId, initialRoute });

  useEffect(() => {
    if (
      inputRef.current.characterId === characterId &&
      inputRef.current.initialRoute === initialRoute
    ) {
      return;
    }

    inputRef.current = { characterId, initialRoute };
    const nextRoute = getRouteForCharacter(characterId, initialRoute);
    setRoute(nextRoute);
    setSelectedPointIndex((index) =>
      index !== null && nextRoute.points[index] ? index : null
    );
    setValidationResult(validateRoute(nextRoute));
  }, [characterId, initialRoute]);

  // 路线变更处理
  const commitRoute = useCallback(
    (nextRoute: Route) => {
      const normalizedRoute = normalizeRoute(nextRoute);
      setRoute(normalizedRoute);
      setValidationResult(validateRoute(normalizedRoute));
      onRouteChange?.(normalizedRoute);
    },
    [onRouteChange]
  );

  // 添加路线点
  const handleAddPoint = () => {
    const newPoint = createRoutePoint([0, 0, 0]);
    const insertIndex =
      selectedPointIndex === null ? route.points.length : selectedPointIndex + 1;
    const nextRoute = addRoutePoint(route, newPoint, insertIndex);
    commitRoute(nextRoute);
    setSelectedPointIndex(insertIndex);
  };

  // 删除路线点
  const handleRemovePoint = (pointId: string) => {
    const nextRoute = removeRoutePoint(route, pointId);
    commitRoute(nextRoute);
    setSelectedPointIndex(null);
  };

  // 更新路线点
  const handleUpdatePoint = (point: RoutePoint) => {
    const nextRoute = {
      ...route,
      points: route.points.map((p) => (p.id === point.id ? point : p)),
    };
    commitRoute(nextRoute);
  };

  // 选择路线点
  const handleSelectPoint = (index: number) => {
    setSelectedPointIndex(index);
  };

  // 更改插值算法
  const handleInterpolationChange = (type: InterpolationType) => {
    const nextRoute = { ...route, interpolationType: type };
    commitRoute(nextRoute);
  };

  // 切换循环模式
  const handleLoopToggle = () => {
    const nextRoute = { ...route, loop: !route.loop };
    commitRoute(nextRoute);
  };

  const handleDurationChange = (duration: number) => {
    if (Number.isFinite(duration) && duration > 0) {
      commitRoute({ ...route, duration });
    }
  };

  return (
    <div className="flex flex-col gap-3 p-4">
      {/* 头部：路线信息 */}
      <div className="flex items-center justify-between border-b border-[#303237] pb-3">
        <h3 className="text-xs font-semibold text-[#e0e1e4]">路线编辑器</h3>
        <div className="flex items-center gap-2">
          {/* 插值算法选择 */}
          <Select
            value={route.interpolationType}
            onValueChange={(v) =>
              handleInterpolationChange(v as InterpolationType)
            }
          >
            <SelectTrigger size="sm" className="h-7 border-[#303237] bg-[#202225] text-xs text-[#e0e1e4]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="catmull-rom">Catmull-Rom (平滑)</SelectItem>
              <SelectItem value="linear">Linear (线性)</SelectItem>
            </SelectContent>
          </Select>

          {/* 循环开关 */}
          <label className="flex items-center gap-1 text-[10px] text-[#9ca0a8]">
            <input
              type="checkbox"
              checked={route.loop || false}
              onChange={handleLoopToggle}
              className="size-3"
            />
            循环
          </label>
        </div>
      </div>

      <label className="flex items-center justify-between gap-3">
        <span className={labelClass}>时长 (秒)</span>
        <input
          type="number"
          min="0.1"
          step="0.1"
          value={route.duration ?? 10}
          onChange={(e) => handleDurationChange(e.currentTarget.valueAsNumber)}
          className={`${inputClass} w-24 px-2 py-1 text-right`}
          aria-label="路线时长（秒）"
        />
      </label>

      {/* 路线点列表 */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <label className={`${labelClass}`}>路线点</label>
          <span className="text-[10px] text-[#6b7079]">
            {route.points.length} 点
          </span>
        </div>

        {route.points.length > 0 ? (
          <div className="flex max-h-60 flex-col gap-2 overflow-y-auto">
            {route.points.map((point, index) => (
              <RoutePointEditor
                key={point.id}
                point={point}
                index={index}
                isSelected={selectedPointIndex === index}
                onUpdate={handleUpdatePoint}
                onSelect={() => handleSelectPoint(index)}
                onDelete={() => handleRemovePoint(point.id)}
              />
            ))}
          </div>
        ) : (
          <div className="rounded-md border border-dashed border-[#35383e] bg-[#191b1e] py-8 text-center">
            <p className="text-[10px] text-[#6b7079]">
              暂无路线点，点击下方按钮添加
            </p>
          </div>
        )}

        <button
          type="button"
          className={`${buttonClass} self-start`}
          onClick={handleAddPoint}
        >
          + 添加路线点
        </button>
      </div>

      {/* 路线统计 */}
      {route.points.length >= 2 && (
        <div className="flex flex-col gap-2 rounded-md border border-[#303237] bg-[#191b1e] p-3">
          <div className="flex items-center justify-between">
            <span className={`${labelClass}`}>路线长度</span>
            <span className="text-[10px] text-[#9ca0a8]">
              {route.points.length - 1} 段
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className={`${labelClass}`}>预计时长</span>
            <span className="text-[10px] text-[#9ca0a8]">
              {route.duration} 秒
            </span>
          </div>
        </div>
      )}

      {/* 验证错误显示 */}
      {!validationResult.isValid && (
        <div className="rounded-md border border-[#ef5350] bg-[#ef5350]/10 p-3">
          <p className="text-[10px] font-semibold text-[#ef5350]">
            路线验证失败:
          </p>
          <ul className="ml-4 list-disc text-[10px] text-[#ef5350]">
            {validationResult.errors.map((error, i) => (
              <li key={i}>{error}</li>
            ))}
          </ul>
        </div>
      )}

    </div>
  );
}

/**
 * 路线播放器组件
 * 用于预览路线动画效果
 */
export interface RoutePlayerProps {
  route: Route;
  isPlaying: boolean;
  onPlayStateChange?: (isPlaying: boolean) => void;
  onProgressChange?: (progress: number) => void;
}

export function RoutePlayer({
  route,
  isPlaying,
  onPlayStateChange,
  onProgressChange,
}: RoutePlayerProps) {
  const [progress, setProgress] = useState(0);

  const handleTogglePlay = () => {
    onPlayStateChange?.(!isPlaying);
  };

  const handleProgressChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newProgress = parseFloat(e.target.value) / 100;
    setProgress(newProgress);
    onProgressChange?.(newProgress);
  };

  return (
    <div className="flex flex-col gap-2 p-3">
      {/* 播放控制 */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          className={`${buttonClass} size-8`}
          onClick={handleTogglePlay}
        >
          {isPlaying ? "⏸" : "▶"}
        </button>

        {/* 进度条 */}
        <input
          type="range"
          min="0"
          max="100"
          value={progress * 100}
          onChange={handleProgressChange}
          className="flex-1"
        />

        {/* 时间显示 */}
        <span className="text-[10px] text-[#9ca0a8]">
          {Math.floor(progress * (route.duration ?? 10))}s / {route.duration ?? 10}s
        </span>
      </div>

      {/* 路线信息 */}
      <div className="flex items-center justify-between text-[10px] text-[#6b7079]">
        <span>{route.points.length} 点</span>
        <span>{route.interpolationType}</span>
        <span>{route.loop ? "循环" : "单向"}</span>
      </div>
    </div>
  );
}
