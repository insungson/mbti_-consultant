import type { LogFields } from "./log";

/** 요청 하나가 들고 다니는 값 */
export type AppEnv = {
  Bindings: {
    /** 연결한 쪽의 주소. 서버(Bun.serve)가 넣어 준다 */
    ip?: string;
  };
  Variables: {
    requestId: string;
    /** requireDevice 를 지난 경로에서만 있다 */
    deviceId: string;
    /** 처리하는 쪽이 로그에 더할 칸 */
    logFields: LogFields;
    /**
     * 스트리밍 응답용: 로그를 지금 쓰지 않고 붙잡아 둔다. 돌려받은 함수를 답변이 끝났을 때 부르면 그때 한 줄을 쓴다
     * (토큰 수 · 끝난 이유가 그때 정해진다).
     */
    holdLog: () => () => void;
  };
};
