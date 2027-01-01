/**
 * 영상의 시간표. [영상의 초, 게임 속 시각]의 목록이고 사이는 직선으로 잇는다.
 * 시각은 첫날 0시부터 센 시간이라 24를 넘을 수 있다.
 */
export type Clock = [second: number, hour: number][];

/** 영상의 지금 초에 보일 시(0~23). 정각으로 내린다. */
export function hourAt(clock: Clock, second: number): number {
  let next = 1;
  while (next < clock.length - 1 && clock[next][0] <= second) next++;
  const [fromSecond, fromHour] = clock[next - 1];
  const [toSecond, toHour] = clock[next];
  const part = Math.min(Math.max((second - fromSecond) / (toSecond - fromSecond), 0), 1);
  // 계산의 끝자리 오차로 정각이 한 시간 앞으로 읽히지 않게 아주 조금 더한다.
  return Math.floor(fromHour + part * (toHour - fromHour) + 1e-4) % 24;
}
