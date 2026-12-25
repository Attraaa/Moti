<div align="center">

<img src="front/public/icon.png" alt="Moti 로고" width="96">

# Moti

**컴퓨터 앞에서의 목 자세, 눈 깜빡임, 타자 습관을 카메라로 살펴보는 Windows 데스크톱 앱**

![Windows x64](https://img.shields.io/badge/Windows-x64-0078D4)
![Electron 45](https://img.shields.io/badge/Electron-45-47848F?logo=electron&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript 6](https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white)
![Python 3.12](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)

[**내려받기**](https://github.com/Attraaa/Graduation-Project/releases)

<img src="docs/images/home.png" alt="상체와 키보드를 동시에 측정하는 홈 화면" width="820">

<sub>화면 속 사용자와 수치는 예시입니다.</sub>

</div>

## 소개

작업에 집중하다 보면 목이 언제부터 앞으로 나왔는지, 눈을 얼마나 깜빡였는지, 어떤 손가락으로 키를 눌렀는지 스스로 알기 어렵습니다. Moti는 작업하는 동안 이 습관들을 측정하고, 자세가 흐트러지면 알려 주고, 기록을 모아 변화를 보여 줍니다.

상체는 웹캠으로, 손은 키보드를 내려다보는 카메라로 측정합니다. 몸에 착용하는 장비는 필요 없습니다. 압축을 풀면 바로 실행할 수 있고 회원가입과 인터넷 연결도 필요 없습니다.

## 주요 기능

| 기능 | 설명 |
| --- | --- |
| **목 자세** | 직접 학습한 거북목 추정 모델이 정면 영상만으로 목이 앞으로 나온 정도를 점수와 추정 각도로 보여 줍니다. |
| **좌우 균형** | 고개와 어깨가 옆으로 기운 정도를 점수로 보여 줍니다. |
| **눈 깜빡임** | 개인별 눈 크기에 맞춰 1분 동안 깜빡인 횟수를 셉니다. |
| **키보드 운지** | 키를 누른 손가락을 찾아 권장 손가락과 비교하고, 키별 히트맵으로 정리합니다. |
| **알림과 오버레이** | 점수가 기준 아래에 머물면 Windows 알림을 보냅니다. 작은 창을 띄워 다른 작업 중에도 점수를 볼 수 있습니다. |
| **통계와 학습이력** | 1일, 7일, 30일 단위의 변화와 측정별 기록을 확인합니다. |
| **총평** | 최대 7일의 기록을 잘한 점, 아쉬운 점, 다음 목표로 정리하고 습관 하나를 제안합니다. |

목과 좌우 균형 점수는 측정을 시작할 때 5초 동안 잡은 자신의 기준 자세와 비교한 값입니다.

## 화면

| 자세 통계 | 키보드 통계 |
| :---: | :---: |
| <img src="docs/images/stats-posture.png" alt="날짜별 목 점수와 좌우 균형 점수"> | <img src="docs/images/stats-keyboard.png" alt="키보드 훈련 점수와 연습 변화"> |
| **학습이력** | **총평** |
| <img src="docs/images/history.png" alt="달력과 측정별 기록"> | <img src="docs/images/review.png" alt="고른 날짜의 결과표와 총평"> |

## 시작하기

64비트 Windows 10이나 11과 웹캠이 필요합니다. 상체와 키보드를 함께 측정하려면 카메라가 두 대 있어야 합니다.

1. [Releases](https://github.com/Attraaa/Graduation-Project/releases)에서 `Moti-버전-windows-x64.zip`을 내려받습니다.
2. 압축을 풀고 `Moti` 폴더를 바탕 화면이나 문서 폴더에 둡니다.
3. `Moti.exe`를 실행합니다. "Windows의 PC 보호" 창이 나오면 **추가 정보**를 누른 뒤 **실행**을 누릅니다. 코드 서명을 하지 않은 앱이라서 나오는 안내입니다.
4. 홈에서 **시작**을 누르고 화면 가운데를 보며 5초 동안 바르게 앉으면 측정이 시작됩니다.

기록과 설정은 `Moti` 폴더 안의 `data` 폴더에 저장됩니다. 다른 PC로 옮기거나 백업할 때는 `Moti` 폴더를 통째로 복사합니다.

## 동작 방식

```mermaid
flowchart LR
  CAM1[웹캠] --> UP
  CAM2[키보드 카메라] --> KEY
  subgraph PC[사용자 PC]
    UP[상체 분석<br>목 · 좌우 균형 · 깜빡임] --> APP[Moti 앱<br>점수 · 알림]
    KEY[키보드 분석<br>손끝 · 누른 키] --> APP
    APP --> DB[(data 폴더)]
    DB --> VIEW[통계 · 학습이력 · 총평]
  end
```

**카메라 영상과 입력한 글자는 저장하지 않습니다.** 영상은 사용자 PC 안에서 분석한 뒤 바로 버립니다. 기록에는 점수와 시간, 키와 손가락별 횟수만 남고 인터넷으로 보내지 않습니다.

## 기술 스택

| 영역 | 사용 기술 |
| --- | --- |
| 데스크톱 앱 | Electron, React, TypeScript, Vite, Tailwind CSS, Recharts |
| 상체 분석 | MediaPipe Pose, Face Landmarker, ONNX Runtime Web |
| 키보드 분석 | Python, OpenCV, MediaPipe Hands, YOLO, ONNX Runtime |
| 기록 저장 | SQLite |

## 직접 빌드하기

저장소를 받은 뒤 아래 명령을 차례로 실행합니다. Node.js와 Python은 저장소 폴더 안에 설치되고, 처음 설치할 때는 인터넷 연결이 필요합니다.

```bat
setup.cmd
```

```bat
moti.cmd app
```

`moti.cmd package`는 배포용 zip을 만듭니다. 테스트와 배포 방법은 [개발과 배포](docs/development.md)에 있습니다.

## 폴더 구조

```text
front/            Electron 앱과 화면, 상체 분석
keyboard-detect/  키보드와 손가락 분석기
database/         기록 형식과 SQLite 저장소
scripts/          설치, 실행, 배포 스크립트
docs/             설계와 개발 문서
```

## 서버 버전

회원가입과 로그인, API 서버, AI 총평, 주변 병원 찾기가 들어 있는 이전 버전은 [server-version 브랜치](https://github.com/Attraaa/Graduation-Project/tree/server-version)에 있습니다.

## 문서

- [구조](docs/architecture.md)
- [측정 방식과 점수](docs/measurement.md)
- [총평](docs/review.md)
- [기록 저장](database/README.md)
- [키보드 분석기](keyboard-detect/README.md)
- [개발과 배포](docs/development.md)

## 라이선스

Moti는 [AGPL-3.0](LICENSE) 라이선스로 공개합니다. 함께 쓰는 모델과 라이브러리의 라이선스는 [개발과 배포](docs/development.md#라이선스)에 있습니다.

> [!NOTE]
> Moti의 점수와 각도는 작업 습관을 돌아보기 위한 참고값이며 의학적 진단이 아닙니다.
