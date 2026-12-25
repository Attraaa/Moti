# 서버와 개발 안내

이 버전은 앱, API 서버, MySQL로 이루어집니다. 영상은 앱이 분석하고 서버는 계정과 기록을 맡습니다.

```mermaid
flowchart LR
  APP["Moti 앱<br/>front, keyboard-detect"] -->|"로그인 토큰"| API["API 서버<br/>server"]
  API --> DB[("MySQL")]
  API -->|"기록 요약"| AI["모델 서버<br/>습관 문장 고르기"]
  API -->|"진료과와 위치"| KAKAO["카카오 로컬 API"]
  API -->|"인증 코드"| SMTP["메일 서버"]
```

`database` 폴더의 기록 형식과 검증은 앱과 서버가 함께 씁니다.

## 명령

| 명령 | 하는 일 |
| --- | --- |
| `setup.cmd` | Node.js, Python, 의존성을 프로젝트 폴더에 설치. `server/.env`가 없으면 예시로 만들고 `JWT_SECRET`을 채움 |
| `moti.cmd server` | API 서버를 개발 모드로 실행 |
| `moti.cmd app` | 앱을 개발 모드로 실행 |
| `moti.cmd keyboard` | 앱 없이 키보드 분석기만 카메라로 확인 |
| `moti.cmd check` | 타입 검사, 린트, 앱과 서버와 분석기의 테스트 |
| `moti.cmd package` | Windows 설치 파일 만들기 |

`moti.cmd package`를 쓰려면 `front/.env.local`의 `VITE_MOTI_API_URL`이 HTTPS 주소여야 합니다. 아니면 빌드를 멈춥니다.

macOS에서는 `setup.command`와 `moti.command`를 씁니다. 키보드 분석기는 64비트 Windows만 지원하므로 `moti.command keyboard`와 `check`의 분석기 검사는 실패합니다.

## 서버 설정

`server/.env`에 적습니다. 이 파일은 Git에 올리지 않습니다.

| 이름 | 뜻 | 비워 두면 |
| --- | --- | --- |
| `PORT` | 서버의 포트 | 4000번을 씀 |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | MySQL 접속 정보 | `localhost:3306`의 `moti`에 비밀번호 없이 `root`로 접속함 |
| `JWT_SECRET` | 로그인 토큰의 서명 키. 32자 이상 | 서버가 시작하지 않음 |
| `JWT_EXPIRES_IN` | 로그인이 유지되는 시간 | 7일 |
| `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` | 인증 메일을 보낼 계정 | 회원가입, 이메일 변경, 아이디 찾기, 비밀번호 재설정을 쓸 수 없음 |
| `SMTP_PORT`, `MAIL_FROM` | 메일 서버의 포트와 보내는 사람 표시 | 465번 포트와 `SMTP_USER`의 주소를 씀 |
| `KAKAO_REST_API_KEY` | 병원 검색에 쓰는 키 | 주변 병원 찾기를 쓸 수 없음 |
| `MOTI_REVIEW_GATEWAY_URL` | [모델 서버](ai-review.md#모델-서버)의 주소 | AI 총평을 쓸 수 없음 |
| `MOTI_AI_REVIEW_ENABLED` | `false`로 두면 AI 총평을 끔 | 켜져 있음 |
| `MOTI_TRUST_LOOPBACK_PROXY` | 같은 PC에 있는 프록시 뒤에서 실행할 때 `true` | 프록시가 알려 준 접속 주소를 믿지 않음 |

## 데이터베이스

새 데이터베이스에는 `server/schema.sql`을 한 번 실행합니다. 이 파일은 같은 이름의 표를 지우고 새로 만들므로 쓰고 있는 데이터베이스에서는 실행하지 않습니다.

예전 코드로 만든 데이터베이스에는 `server/migrations`의 파일을 번호 순서대로 적용합니다. 표의 내용은 [기록 저장](../database/README.md)에 있습니다.

## 주변 병원 찾기

1. [Kakao Developers](https://developers.kakao.com)에서 앱을 만들고 카카오맵 사용 설정을 켭니다.
2. REST API 키를 `server/.env`의 `KAKAO_REST_API_KEY`에 넣습니다.
3. 지도를 보려면 JavaScript 키를 `front/.env.local`의 `VITE_KAKAO_JS_KEY`에 넣습니다. 카카오의 JavaScript SDK 도메인에는 `http://localhost:5173`을 등록하고, 설치한 앱에서도 쓰려면 `file://`을 함께 등록합니다.

JavaScript 키가 없으면 지도 없이 목록만 보여 줍니다. 이 키는 빌드한 앱에 그대로 들어가므로 앱을 받은 사람은 누구나 볼 수 있습니다.

입력한 위치는 그대로, 현재 위치는 약 1km 단위로 반올림해서 카카오에 보냅니다. 서버에는 저장하지 않습니다.

## 서버에 올리기

1. 저장소의 `server`와 `database` 폴더를 나란히 둡니다. 서버를 빌드할 때 `database`의 코드를 함께 묶습니다.
2. `server`에서 `npm ci`, `npm run build`, `npm start`를 차례로 실행합니다.
3. HTTPS를 처리하는 프록시를 앞에 둡니다. 프록시가 `X-Forwarded-For`를 실제 접속 주소로 덮어쓰게 한 다음 `MOTI_TRUST_LOOPBACK_PROXY`를 `true`로 바꿉니다.

`node dist/reviewServer.js`는 AI 총평만 따로 실행합니다. 이 서버는 `127.0.0.1`에서만 연결을 받습니다.

## API

| 경로 | 역할 |
| --- | --- |
| `/api/auth` | 회원가입, 로그인, 계정 정보, 이메일 인증, 아이디 찾기, 비밀번호 재설정 |
| `/api/records` | 상체, 깜빡임, 키보드 기록의 저장, 조회, 삭제 |
| `/api/ai/review` | AI 총평 |
| `/api/hospitals` | 주변 병원 찾기 |
| `/api/sessions`, `/api/statistics`, `/api/feedback` | 예전 기록 형식의 API. 앱은 쓰지 않음 |
| `/health` | 서버가 켜져 있는지 확인 |

`/api/auth`의 가입, 로그인, 인증과 `/health`를 뺀 경로에는 로그인 토큰이 필요합니다.

## 보안과 개인정보

- 카메라 영상과 입력한 글자는 서버로 보내지 않습니다. 서버에는 계정 정보와 점수, 시간, 키와 손가락별 횟수를 저장합니다.
- 비밀번호는 bcrypt 해시로 저장하고, 메일로 보낸 인증 코드도 해시만 저장합니다.
- 앱은 로그인 토큰을 Windows의 암호화 기능으로 PC에 저장합니다. 비밀번호를 바꾸면 이전 토큰은 쓸 수 없습니다.
- 로그인, 회원가입, 메일 발송, AI 총평에는 요청 횟수 제한이 있습니다.
- `http://localhost:4000`은 암호화하지 않는 주소입니다. 다른 PC에서 접속하는 서버에는 HTTPS를 씁니다.

## 테스트

`moti.cmd check`의 서버 테스트는 데이터베이스 없이 실행됩니다. 실제 MySQL로도 검사하려면 데이터베이스를 만들 수 있는 계정을 환경 변수 `MOTI_TEST_MYSQL_URL`에 `mysql://사용자:비밀번호@주소:포트` 형식으로 지정합니다. 테스트는 임시 데이터베이스를 만들고 끝나면 지웁니다.

화면은 따로 확인합니다. `front`에서 `npm run test:layout`을 실행하면 PC에 설치된 Chrome이나 Edge로 창 크기를 바꿔 가며 화면이 잘리거나 겹치지 않는지 검사합니다. `npm run dev:browser`는 화면만 브라우저로 엽니다. 이 서버에서 `/tests/eye-browser.html`과 `/tests/mediapipe-switch-browser.html`을 열면 깜빡임 분석과 모델 전환을 직접 확인할 수 있습니다.

거북목 모델이 학습할 때와 같은 값을 내는지 비교하는 테스트에는 연구 참가자의 얼굴 좌표가 필요합니다. 이 좌표는 저장소에 올리지 않으며, 없으면 테스트를 건너뜁니다.
