# AI 총평

총평은 고른 날짜의 기록을 한 화면에 정리합니다. 하루부터 최대 7일까지 고를 수 있습니다. 결과표와 그래프는 앱이 계산하고, 글은 API 서버의 규칙이 만듭니다. AI 모델은 마지막에 권하는 습관 한 가지를 고릅니다.

구간은 자기 기록을 견주어 보기 위한 참고값이며 진단 기준이 아닙니다.

## 결과표

| 항목 | 좋음 | 주의 | 개선 필요 |
| --- | --- | --- | --- |
| 목 각도, 추정 CVA | 49° 이상 | 46~48° | 46° 미만 |
| 좌우 균형 | 알림 점수 이상 | 알림 점수 미만 | |
| 깜빡임, 1분 | 12회 이상 | 8~11회 | 8회 미만 |

고른 기간보다 앞선 7일의 평균을 **이전 7일**로 함께 보여 줍니다. 점수 계산 방법이 다른 기록은 섞지 않습니다.

키보드는 타자 점수, 일관성, 키별로 쓴 손가락을 보여 줍니다.

## 구간의 근거

### 목 각도

Zárate-Tejero 외의 연구는 의자에 앉은 사람들의 옆 사진에서 CVA를 쟀습니다. 18~25세의 평균은 52.55°, 표준편차는 6.78°였습니다.

- 좋음의 시작인 49°는 평균에서 표준편차의 절반을 뺀 값입니다.
- 개선 필요가 시작되는 46°는 평균에서 표준편차를 뺀 값입니다.
- 화면의 "20대 평균 52.5°"와 앱의 기준 CVA 52°도 이 연구에서 왔습니다.

기준 CVA가 52°일 때 49°는 목 점수 약 94점, 46°는 약 88점입니다. 알림은 기본적으로 70점, 약 37°부터 울립니다. 그래서 알림이 없던 날에도 총평에 주의나 개선 필요가 나올 수 있습니다.

### 깜빡임

- 12회는 깜빡임 사이가 5초를 넘지 않는 횟수입니다. 아시아 안구건조증학회는 증상이 있으면서 눈물막이 5초 안에 깨지는 경우를 안구건조증으로 봅니다.
- 8회는 화면을 볼 때의 횟수로 자주 인용되는 1분 7회보다 조금 많은 값입니다.
- "평균 15회"는 Cleveland Clinic이 안내하는 성인의 평소 횟수 14~17회에서 골랐습니다.
- Uchino 외의 연구는 컴퓨터를 쓰는 직장인 858명의 깜빡임을 1분 동안 셌습니다. 눈물막이 깨진 뒤에야 깜빡인 집단은 평균 7.6회, 그보다 먼저 깜빡인 집단은 평균 22.7회였습니다.

### 좌우 균형

환경설정의 알림 점수를 그대로 씁니다. 연구에서 가져온 값이 아닙니다.

## 목 각도 곡선

측정을 시작한 때부터 시간이 지나면서 목 각도가 어떻게 달라졌는지 보여 줍니다. 5분마다 한 점을 찍고, 그 5분 동안 1분 이상 관찰한 경우에만 표시합니다. 회색 선은 측정 하나하나, 초록 선은 모든 측정의 평균입니다. 처음 20분과 그 뒤의 평균도 비교합니다.

## 글을 만드는 규칙

- 하루 총평은 누적 측정의 마지막 10분과 그 앞을 비교합니다. 두 구간을 각각 1분 이상 관찰했고 평균이 3점 이상 다를 때만 달라졌다고 씁니다.
- 기간 총평은 측정한 날끼리 평균을 비교하고 3점 이상 달라진 날을 고릅니다. 기록이 없는 날은 건너뜁니다.
- 80점 이상은 잘한 점에 넣습니다. 5분 이상 관찰한 평균이 60점보다 낮으면 아쉬운 점에 넣습니다.
- 타자는 200번 이상 판정했고 판정 비율이 50% 이상일 때만 평가합니다. 권장하지 않는 손가락을 20% 이상 쓴 키는 키 이름을 적습니다.
- 잘한 점, 아쉬운 점, 다음 목표는 세 가지까지만 씁니다.
- 서버가 점수가 가장 낮거나 가장 많이 내려간 항목에 맞는 습관 문장을 준비하고, 모델이 그중 하나를 고릅니다. 모델이 고르지 못하면 첫 번째 문장을 씁니다.

결과표와 구간은 `front/src/features/ai-review/reviewResult.ts`에 있습니다. 글의 규칙은 `server/src/services/`에 있으며 하루 총평은 `reviewFacts.ts`, 기간 총평은 `rangeReviewFacts.ts`, 습관 문장은 `reviewAdvice.ts`가 맡습니다.

## 모델 서버

모델을 실행하는 서버의 코드는 이 저장소에 없습니다. 아래 형식에 맞는 서버를 준비하고 그 주소를 `server/.env`의 `MOTI_REVIEW_GATEWAY_URL`에 적습니다. HTTPS 주소이거나 API 서버와 같은 PC의 주소여야 합니다.

```http
POST /review
Content-Type: application/json

{"record": "기록 요약과 습관 문장 후보"}
```

```json
{"summary": "고른 습관 문장으로 끝나는 글", "model": "gemma3:4b"}
```

- 모델에 줄 지시문은 `server/minipc/system-prompt.txt`에 있습니다. Ollama의 `gemma3:4b`에 맞춰 썼습니다.
- 95초 안에 답해야 합니다. 다른 요청을 처리하고 있으면 429나 503으로 답합니다.
- `record`에는 날짜, 점수와 깜빡임의 평균, 측정 시간과 횟수, 키별 비율이 들어갑니다. 영상, 입력한 글자, 계정 정보는 들어가지 않습니다.
- API 서버는 총평을 동시에 두 개, 한 시간에 90개까지 만들고 만든 총평은 저장하지 않습니다.

## 출처

- Zárate-Tejero 외, 2024. Measuring Craniovertebral Angle Reference Values in Adults Using Kinovea Software. [Applied Sciences 14(19), 8639](https://doi.org/10.3390/app14198639)
- Uchino 외, 2018. Association between tear film break up time and blink interval in visual display terminal users. [International Journal of Ophthalmology 11(10), 1691–1697](https://doi.org/10.18240/ijo.2018.10.18)
- Tsubota와 Nakamori, 1993. Dry eyes and video display terminals. [New England Journal of Medicine 328(8), 584](https://doi.org/10.1056/NEJM199302253280817)
- Inomata 외, 2018. Changes in Distribution of Dry Eye Disease by the New 2016 Diagnostic Criteria from the Asia Dry Eye Society. [Scientific Reports 8, 1918](https://doi.org/10.1038/s41598-018-19775-3)
- Cleveland Clinic. [Blinking](https://my.clevelandclinic.org/health/body/blinking)
