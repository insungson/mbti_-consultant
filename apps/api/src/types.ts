import type { LogFields } from "./log";

/** 요청 하나가 들고 다니는 값 */
export type AppEnv = {
  Variables: {
    requestId: string;
    /** requireDevice 를 지난 경로에서만 있다 */
    deviceId: string;
    /** 처리하는 쪽이 로그에 더할 칸 */
    logFields: LogFields;
  };
};
