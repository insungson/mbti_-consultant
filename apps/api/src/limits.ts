// 길이 · 이력 제한과 사용 한도. 웹과 같은 파일을 읽는다 (docs/plan/stage2_plan.md P6)
import limits from "../../../data/chat-limits.json";

export const chatLimits = {
  message: { maxChars: limits.message.maxChars },
  history: {
    // 짝(사용자 → 상담사)으로 보내므로 짝수로 맞춘다
    maxMessages: limits.history.maxMessages - (limits.history.maxMessages % 2),
    maxCharsPerMessage: limits.history.maxCharsPerMessage,
  },
  usage: { ...limits.usage },
  session: { ...limits.session },
  events: { ...limits.events },
} as const;

/** 본문 크기 제한(바이트). 이력을 꽉 채운 요청(한글 3바이트)보다 넉넉하게 */
export const MAX_BODY_BYTES = 256 * 1024;
