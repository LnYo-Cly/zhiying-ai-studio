/**
 * 导演台iframe通信协议扩展
 * 支持角色姿态数据的双向传输
 */

import type { CharacterPoseId, DirectorTransform } from './types';

/**
 * 导演台消息类型
 */
export type DirectorDeskMessageType =
  | 'INIT_CONTEXT'
  | 'SET_CHARACTER_POSE'
  | 'GET_CHARACTER_POSE'
  | 'POSE_UPDATE_CONFIRMED'
  | 'POSE_UPDATE_FAILED'
  | 'CAPTURE_REFERENCE_FRAME'
  | 'SYNC_SCENE_STATE';

/**
 * 角色姿态数据
 */
export interface CharacterPoseData {
  /** 角色ID */
  characterId: string;
  /** 姿态ID */
  poseId: CharacterPoseId;
  /** 控制参数 */
  controls: Record<string, number>;
  /** 变换参数 */
  transform?: DirectorTransform;
  /** 时间戳 */
  timestamp: number;
}

/**
 * 导演台消息基础接口
 */
export interface DirectorDeskMessage {
  type: DirectorDeskMessageType;
  messageId: string;
  timestamp: number;
}

/**
 * 设置角色姿态消息
 */
export interface SetCharacterPoseMessage extends DirectorDeskMessage {
  type: 'SET_CHARACTER_POSE';
  payload: CharacterPoseData;
}

/**
 * 获取角色姿态消息
 */
export interface GetCharacterPoseMessage extends DirectorDeskMessage {
  type: 'GET_CHARACTER_POSE';
  payload: {
    characterId: string;
  };
}

/**
 * 姿态更新确认消息
 */
export interface PoseUpdateConfirmedMessage extends DirectorDeskMessage {
  type: 'POSE_UPDATE_CONFIRMED';
  payload: {
    characterId: string;
    poseId: CharacterPoseId;
    success: true;
  };
}

/**
 * 姿态更新失败消息
 */
export interface PoseUpdateFailedMessage extends DirectorDeskMessage {
  type: 'POSE_UPDATE_FAILED';
  payload: {
    characterId: string;
    error: string;
    success: false;
  };
}

/**
 * 导演台消息响应
 */
export type DirectorDeskResponse =
  | PoseUpdateConfirmedMessage
  | PoseUpdateFailedMessage
  | CharacterPoseData;

/**
 * 导演台通信管理器
 */
export class DirectorDeskCommunication {
  private iframe: HTMLIFrameElement | null = null;
  private messageHandlers = new Map<string, (response: DirectorDeskResponse) => void>();
  private messageId = 0;
  private timeout = 5000; // 5秒超时

  /**
   * 初始化通信管理器
   */
  constructor(iframe: HTMLIFrameElement | null) {
    this.iframe = iframe;
    this.setupMessageListener();
  }

  /**
   * 设置消息监听器
   */
  private setupMessageListener(): void {
    if (typeof window === 'undefined') return;

    window.addEventListener('message', (event) => {
      // 验证消息来源
      if (!this.iframe || event.source !== this.iframe.contentWindow) {
        return;
      }

      const response = event.data as DirectorDeskResponse;
      this.handleMessage(response);
    });
  }

  /**
   * 处理接收到的消息
   */
  private handleMessage(response: DirectorDeskResponse): void {
    if (typeof response === 'object' && 'messageId' in response) {
      const handler = this.messageHandlers.get(response.messageId);
      if (handler) {
        handler(response);
        this.messageHandlers.delete(response.messageId);
      }
    }
  }

  /**
   * 生成唯一消息ID
   */
  private generateMessageId(): string {
    return `msg_${Date.now()}_${this.messageId++}`;
  }

  /**
   * 发送消息到导演台
   */
  private async sendMessage<T extends DirectorDeskMessage>(
    message: T
  ): Promise<DirectorDeskResponse> {
    return new Promise((resolve, reject) => {
      if (!this.iframe || !this.iframe.contentWindow) {
        reject(new Error('导演台iframe未初始化'));
        return;
      }

      const messageId = message.messageId;

      // 设置响应处理器
      this.messageHandlers.set(messageId, (response) => {
        resolve(response);
      });

      // 设置超时
      const timeout = setTimeout(() => {
        this.messageHandlers.delete(messageId);
        reject(new Error(`消息超时: ${message.type}`));
      }, this.timeout);

      // 清理超时
      this.messageHandlers.set(messageId, (response) => {
        clearTimeout(timeout);
        resolve(response);
      });

      // 发送消息
      this.iframe.contentWindow.postMessage(message, '*');
    });
  }

  /**
   * 设置角色姿态
   */
  async setCharacterPose(data: CharacterPoseData): Promise<boolean> {
    const message: SetCharacterPoseMessage = {
      type: 'SET_CHARACTER_POSE',
      messageId: this.generateMessageId(),
      timestamp: Date.now(),
      payload: data,
    };

    try {
      const response = await this.sendMessage(message);

      if (response.type === 'POSE_UPDATE_CONFIRMED') {
        return true;
      } else if (response.type === 'POSE_UPDATE_FAILED') {
        throw new Error(response.payload.error);
      }

      return false;
    } catch (error) {
      console.error('设置角色姿态失败:', error);
      throw error;
    }
  }

  /**
   * 获取角色姿态
   */
  async getCharacterPose(characterId: string): Promise<CharacterPoseData | null> {
    const message: GetCharacterPoseMessage = {
      type: 'GET_CHARACTER_POSE',
      messageId: this.generateMessageId(),
      timestamp: Date.now(),
      payload: { characterId },
    };

    try {
      const response = await this.sendMessage(message);
      // 这里需要根据实际响应格式调整
      return response as CharacterPoseData;
    } catch (error) {
      console.error('获取角色姿态失败:', error);
      return null;
    }
  }

  /**
   * 更新iframe引用
   */
  updateIframe(iframe: HTMLIFrameElement | null): void {
    this.iframe = iframe;
  }

  /**
   * 清理资源
   */
  destroy(): void {
    this.messageHandlers.clear();
    this.iframe = null;
  }
}

/**
 * 创建导演台通信管理器实例
 */
export function createDirectorDeskCommunication(
  iframe: HTMLIFrameElement | null
): DirectorDeskCommunication {
  return new DirectorDeskCommunication(iframe);
}