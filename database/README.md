# 기록 저장

`database`에는 앱과 API 서버가 함께 쓰는 기록의 형식과 검증이 있습니다. 기록은 계정별로 서버의 MySQL에 저장합니다.

| 파일 | 역할 |
| --- | --- |
| `contracts.ts` | 상체 기록의 형식과 검증 |
| `eye.ts`, `keyboard.ts` | 깜빡임과 키보드 기록의 형식, 검증, 평균 |
| `recorder.ts`, `eyeRecorder.ts` | 측정 결과를 분 단위로 더하는 계산 |
| `localReview.ts` | 총평에 넘기는 값의 형식 |
| `aggregation.ts` | 테스트에서 서버의 통계와 비교하는 계산 |

앱의 요청은 `front/src/features/records/api.ts`가 보내고, 서버에서는 `server/src/routes/records.ts`가 받아 `server/src/repositories/records.ts`가 저장합니다.

## 저장 과정

1. 측정하는 동안 `recorder.ts`와 `eyeRecorder.ts`가 결과를 분 단위로 더합니다.
2. 앱이 바뀐 합계를 번호를 붙인 묶음으로 보냅니다. 상체는 약 1초, 키보드는 약 5초 간격입니다.
3. 서버가 로그인한 계정과 묶음을 검사하고 한 트랜잭션으로 저장합니다.

서버는 아래와 같은 묶음을 거부합니다.

- 다른 계정의 묶음
- 번호를 건너뛰었거나, 같은 번호에 다른 내용이 든 묶음
- 합계가 이전보다 줄었거나, 분 단위 합계와 전체 합계가 맞지 않는 묶음
- 이미 끝난 기록에 덧붙이거나, 기록을 삭제하기 전에 시작한 측정에서 온 묶음

똑같은 묶음이 다시 오면 저장한 것으로 봅니다. 그래서 앱은 저장에 실패한 묶음을 그대로 다시 보낼 수 있습니다.

## 표

| 표 | 한 행의 내용 |
| --- | --- |
| `users` | 계정, 비밀번호의 해시, 이메일, 설정 |
| `record_owners` | 계정의 기록을 모두 삭제할 때마다 1씩 커지는 번호 |
| `posture_records` | 목이나 좌우 균형을 한 번 측정한 기록 |
| `posture_buckets` | 그 기록의 1분 동안의 관찰 시간, 점수 합계, 자세가 무너진 시간과 횟수 |
| `eye_records` | 깜빡임을 한 번 측정한 기록 |
| `eye_buckets` | 그 기록의 1분 동안의 관찰 시간과 깜빡임 수 |
| `keyboard_records` | 키보드를 한 번 측정한 기록 |
| `keyboard_counts` | 날짜, 키, 손가락, 판정이 같은 입력의 횟수 |
| `posture_batches`, `eye_batches`, `keyboard_batches` | 저장한 묶음의 번호와 해시 |
| `email_verification_codes`, `password_reset_codes` | 메일로 보낸 인증 코드의 해시와 남은 시간 |
| `request_limits`, `request_leases` | 요청 횟수와 동시 실행 제한 |
| `sessions`, `posture_logs`, `daily_statistics`, `feedback`, `calibration_references`, `keystroke_events` | 예전 기록 형식. 앱은 쓰지 않음 |

`*_records`는 시작 시각, 상태, 점수 계산 방법, 전체 합계를 JSON으로 저장합니다. 상체를 한 번 측정하면 목, 좌우 균형, 깜빡임 기록이 하나씩 생깁니다. `users`에서 계정을 지우면 그 계정의 기록도 함께 지워집니다.

## 값의 뜻

- `runMs`는 준비 시간을 포함한 측정 시간이고 `validMs`는 점수를 잰 시간입니다.
- 평균 점수는 `scoreTimeSum ÷ validMs`입니다. `validMs`가 0이면 점수가 없는 것이며 0점과 다릅니다.
- 날짜와 시간은 측정을 시작할 때의 시간대로 정합니다. 통계는 실제로 측정한 날짜에, 학습이력은 시작한 날짜에 넣습니다.
- 점수를 계산한 방법이나 손가락을 판정한 방법이 다른 기록은 평균을 섞지 않습니다.

## 종료와 삭제

창을 닫거나 로그아웃하면 앱이 마지막 묶음을 보낸 다음 끝냅니다. 저장하지 못하면 되돌아갈지, 저장하지 못한 기록을 버릴지 묻습니다. 앱이 갑자기 꺼지면 보내지 못한 묶음은 사라지고, 그 기록은 `running` 상태로 남습니다.

환경설정에서 통계를 삭제하면 그 계정의 상체, 깜빡임, 키보드 기록을 서버에서 모두 지웁니다. 총평에 쓰려고 PC에 저장한 `posture-timelines`도 함께 지웁니다. 지운 기록은 되돌릴 수 없습니다.

## 형식을 바꿀 때

`server/schema.sql`과 새 마이그레이션 파일을 함께 고칩니다. 저장한 기록도 읽을 때 같은 검증을 거치므로, 예전 기록을 거부하게 되는 변경에는 기록을 옮기는 SQL이 필요합니다. 테스트는 `front/tests/record-*.test.mjs`와 `server/test/records*.test.ts`입니다.
