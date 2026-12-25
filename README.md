<div align="center">

<img src="front/public/icon.png" alt="Moti 로고" width="96">

# Moti

**컴퓨터 앞에서의 목 자세, 눈 깜빡임, 타자 습관을 카메라로 살펴보는 Windows 데스크톱 앱**

![Windows x64](https://img.shields.io/badge/Windows-x64-0078D4)
![Electron 45](https://img.shields.io/badge/Electron-45-47848F?logo=electron&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript 6](https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white)
![Python 3.12](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)

<img src="docs/images/home.png" alt="키보드와 상체를 동시에 측정하는 홈 화면" width="820">

<sub>화면 속 사용자와 수치는 예시입니다.</sub>

</div>

> [!IMPORTANT]
> **로그인과 서버가 필요한 이전 버전입니다.** 내려받아 바로 쓰는 버전은 [main 브랜치](https://github.com/Attraaa/Graduation-Project/tree/main)에 있습니다.
>
> 공용 서버는 더 이상 운영하지 않습니다. 이 버전은 로그인해야 쓸 수 있으므로, 직접 써 보려면 [서버도 함께 실행](#실행-방법)해야 합니다.

## 소개

작업에 집중하다 보면 목이 언제부터 앞으로 나왔는지, 눈을 얼마나 깜빡였는지, 어떤 손가락으로 키를 눌렀는지 스스로 알기 어렵습니다. Moti는 작업하는 동안 이 습관들을 측정하고, 자세가 흐트러지면 알려 주고, 기록을 모아 변화를 보여 줍니다.

상체는 웹캠으로, 손은 키보드를 내려다보는 카메라로 측정합니다. 몸에 착용하는 장비는 필요 없습니다.

## 주요 기능

| 기능 | 설명 |
| --- | --- |
| **목 자세** | 직접 학습한 거북목 추정 모델이 정면 영상만으로 목이 앞으로 나온 정도를 점수와 추정 각도로 보여 줍니다. |
| **좌우 균형** | 고개와 어깨가 옆으로 기운 정도를 점수로 보여 줍니다. |
| **눈 깜빡임** | 개인별 눈 크기에 맞춰 1분 동안 깜빡인 횟수를 셉니다. |
| **키보드 운지** | 키를 누른 손가락을 찾아 권장 손가락과 비교하고, 키별 히트맵으로 정리합니다. |
| **알림과 오버레이** | 점수가 기준 아래에 머물면 Windows 알림을 보냅니다. 작은 창을 띄워 다른 작업 중에도 점수를 볼 수 있습니다. |
| **통계와 학습이력** | 1일, 7일, 30일 단위의 변화와 측정별 기록을 확인합니다. |
| **AI 총평** | 최대 7일의 기록을 잘한 점, 아쉬운 점, 다음 목표로 정리하고 습관 하나를 제안합니다. |
| **주변 병원 찾기** | 카카오 지도에서 가까운 병원을 찾습니다. |

목과 좌우 균형 점수는 측정을 시작할 때 5초 동안 잡은 자신의 기준 자세와 비교한 값입니다.

## 화면

| 자세 통계 | 키보드 통계 |
| :---: | :---: |
| <img src="docs/images/stats-posture.png" alt="날짜별 목 점수와 좌우 균형 점수"> | <img src="docs/images/stats-keyboard.png" alt="키보드 훈련 점수와 연습 변화"> |

## 동작 방식

```mermaid
flowchart LR
  CAM1[웹캠] --> UP[상체 분석<br>목 · 좌우 균형 · 깜빡임]
  CAM2[키보드 카메라] --> KEY[키보드 분석<br>손끝 · 누른 키]
  subgraph PC[사용자 PC]
    UP --> APP[Moti 앱]
    KEY --> APP
  end
  APP -->|점수 · 시간 · 횟수| API[API 서버]
  API --> DB[(MySQL)]
  API -->|기록 요약| AI[모델 서버<br>AI 총평]
```

**카메라 영상은 사용자 PC 안에서만 분석합니다.** 영상과 입력한 글은 저장하거나 서버로 보내지 않습니다. 서버에는 계정 정보와 점수, 시간, 키별 횟수 같은 측정 집계를 저장합니다.

## 기술 스택

| 영역 | 사용 기술 |
| --- | --- |
| 데스크톱 앱 | Electron, React, TypeScript, Vite, Tailwind CSS, Recharts |
| 상체 분석 | MediaPipe Pose, Face Landmarker, ONNX Runtime Web |
| 키보드 분석 | Python, OpenCV, MediaPipe Hands, YOLO, ONNX Runtime |
| 서버 | Node.js, Express, MySQL, JWT |
| AI 총평 | Ollama, Gemma 3 4B |

## 실행 방법

공용 서버가 없으므로 앱과 API 서버를 모두 자신의 PC에서 실행해야 합니다. Windows x64, MySQL 8, 인증 메일을 보낼 SMTP 계정이 필요합니다.

1. 이 브랜치를 `git clone -b server-version https://github.com/Attraaa/Graduation-Project.git`으로 받은 뒤 `setup.cmd`를 실행합니다. Node.js와 Python이 프로젝트 폴더 안에 설치되고 `server/.env`가 만들어집니다. 첫 설치에는 인터넷 연결이 필요합니다.
2. MySQL에 `moti` 데이터베이스를 새로 만들고, 그 안에서 `server/schema.sql`을 실행합니다.
3. `server/.env`에 데이터베이스 접속 정보와 SMTP 계정을 적습니다.
4. `front/.env.local` 파일을 만들어 `VITE_MOTI_API_URL=http://localhost:4000`을 적습니다.
5. 터미널 두 개를 열어 서버와 앱을 하나씩 실행합니다.

```bat
moti.cmd server
```

```bat
moti.cmd app
```

> [!WARNING]
> `server/schema.sql`은 기존 테이블을 지우고 새로 만듭니다. 쓰고 있는 데이터베이스에서는 실행하지 마세요.

기능마다 필요한 준비가 다릅니다.

| 기능 | 필요한 준비 |
| --- | --- |
| 목 자세, 좌우 균형, 눈 깜빡임, 키보드 측정 | PC 안에서 계산하므로 로그인만 되면 동작합니다. |
| 로그인, 기록 저장, 통계, 학습이력 | API 서버와 MySQL |
| 회원가입, 비밀번호 재설정 | SMTP 계정 |
| 주변 병원 찾기 | 카카오 REST API 키. 지도까지 보려면 JavaScript 키도 필요합니다. |
| AI 총평 | 모델을 실행하는 서버. 이 저장소에는 없으므로 [정해진 형식](docs/ai-review.md#모델-서버)에 맞춰 준비해야 합니다. |

서버 설정과 다른 명령은 [서버와 개발 안내](docs/server.md)에 있습니다.

## 폴더 구조

```text
front/            Electron 앱과 화면, 상체 분석
keyboard-detect/  키보드와 손가락 분석기
server/           API 서버
database/         앱과 서버가 함께 쓰는 기록 형식
docs/             설계와 개발 문서
```

## 문서

- [서버와 개발 안내](docs/server.md)
- [측정 방식과 점수](docs/measurement.md)
- [AI 총평](docs/ai-review.md)
- [기록 저장](database/README.md)
- [키보드 분석기](keyboard-detect/README.md)

## 라이선스

Moti는 [AGPL-3.0](LICENSE) 라이선스로 공개합니다. 키보드 검출 모델을 학습한 Ultralytics YOLO가 이 라이선스를 요구합니다. MediaPipe의 고지는 [NOTICE.md](front/public/models/NOTICE.md)에, 글꼴의 라이선스는 [Pretendard-LICENSE.txt](front/src/assets/fonts/Pretendard-LICENSE.txt)에 있습니다.

> [!NOTE]
> Moti의 점수와 각도는 작업 습관을 돌아보기 위한 참고값이며 의학적 진단이 아닙니다.
