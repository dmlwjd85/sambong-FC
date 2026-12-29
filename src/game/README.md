# src/game 모듈 지도

예전 `initApp.js` 한 파일(약 4,900줄)을 기능별로 나눈 것입니다. 코드 내용은 그대로 옮겼고,
화면에서 부르는 `window.*` 함수 이름도 바뀌지 않았습니다.

| 파일 | 하는 일 |
| --- | --- |
| `initApp.js` | 진입점. 모듈을 모두 불러온 뒤 로그인 화면 준비 → 화면 이벤트 연결 → `initApp()` 순서로 시작 |
| `boot.js` | Firebase 연결(`db`, `auth`), `initApp()`, 실시간 구독 |
| `state.js` | `window.playerState`, `window.allPlayersData` 같은 공용 상태의 처음 값 |
| `constants.js` | 선수 명단, 능력치 이름, 포지션 가중치, 팁, 업적, 강화표, 상점 품목 |
| `utils.js` | 날짜(KST), 이스케이프, 섞기, `sleep` 같은 작은 도우미 |
| `ui.js` | 알림·확인창 큐, 기능 스위치·시즌 표시, 아바타, 축하 효과 |
| `stats.js` | 능력치·OVR·티어·레벨·성장 계산 |
| `login.js` | 이름 고르기·PIN 화면, `handleLogin`, `logout` |
| `nav.js` | 탭 이동, 하단 탭(자주 쓰는 메뉴 최대 6개, 기기·사람별 저장)·전체 메뉴 시트, 오늘의 팁 |
| `locker.js` | 라커룸, 출석 체크, 팀 분류표(최대 6팀·팀당 12명), 편성 적용(`applyTeamPlan`), 감독 포지션 변경 |
| `playerCard.js` | 선수 카드, 레이더 차트, 경험치 처리 |
| `activity.js` | 훈련·경기 기록 추가와 되돌리기 |
| `shop.js` | 상점·강화·장착 (지금은 `config/features.js`에서 꺼져 있음) |
| `gm.js` | 감독 도구: 능력치 수정, 시즌 시작·초기화, 출석 저장, 공지·쇼츠, 선수 추가·삭제 |
| `records.js` | 기록실: 전체 능력치표, 리더보드, 비교, 업적 |
| `sim/engine/matchEngine.js` | 풋살 매치 엔진(화면 없음): 열 명이 0.1초마다 스스로 판단. 패스·드리블·슛·선방·파울·킥인·코너·프리킥·PK·파워플레이·교체·체력·사기. 같은 씨앗이면 같은 경기 (테스트: `matchEngine.test.js`) |
| `sim/playbook.js` | 공격 패턴(에이트·파랄렐라·피보 등)과 수비 노트, 조사(josa) 고르기 |
| `sim/match.js` | **관전 모드** 진행(`runSimMatch`): 엔진을 조금 앞서 돌리며 화면에 맞춰 보여 줌. 보기 방식(전체/주요 장면/빠르게/결과), 작전·교체·외치기·하프타임 대화, 만화 한 컷 |
| `sim/playMatch.js` | **플레이 모드**(직접 뛰기) 진행(`startPlay`): 안내·미션·단추 이름·코치 말·골 다시 보기·하프타임·결과. 결과는 저장하지 않음 |
| `sim/engine/liveMatch.js` | 직접 뛰는 실시간 엔진(1/60초): 매치 엔진 위에 사람이 조작하는 선수. 차기 전 예비 동작, 달려들기, 개인기, 겨눈 슛, 4초 룰, 난이도 (테스트: `liveMatch.test.js`) |
| `sim/playView.js` | 직접 뛰는 화면: 따라다니는 카메라, 패스 길 점선, 힘 막대, 작은 지도, 다시 보기 표시 |
| `sim/play/controls.js`, `sim/play/sfx.js`, `sim/play/playUi.js` | 조이스틱·단추·글쇠·게임패드, 그 자리에서 만드는 효과음, 안내 화면 조각. 배드민턴과 같은 파일 |
| `sim/matchdayShell.js` | 전체 화면 중계 틀(점수판·흐름·자막·아래 탭·판). 배드민턴과 같은 파일 |
| `sim/matchView.js` | 도트 선수들이 뛰는 경기 화면. 엔진보다 조금 뒤를 보여 주며 앞일을 미리 읽어(plan) 차는 동작과 공이 떠나는 때를 맞춤 |
| `sim/liveScene.js` | 전술판이 쓰는 번호표 코트 그림 (matchView의 바탕 클래스) |
| `sim/pixel/athleteDraw.js` | 도트 선수 그리개: 관절 자세를 100×85칸의 그림으로 (여덟 방향, 음영 4단계, 얼굴·머리·등번호). DOM 없이 돌아가 검사 가능 |
| `sim/pixel/poses.js`, `posesLife.js`, `posesFutsal.js` | 동작 모음: 기본(달리기·패스·슛·태클·다이빙) / 몸짓·세리머니(두 앱 공용) / 풋살(발리·헤딩·칩·개인기·골키퍼). `hit`은 공에 닿는 때, `spin`은 도는 동작 |
| `sim/pixel/athleteSprites.js` | 라커룸 얼굴 → 도트 머리 모양, 팀 유니폼, 그린 장 모아 두기, 그림자·고리·공 |
| `sim/pixel/gym.js` | 광고판·관중석·이름표 |
| `sim/pixel/futsalCourt.js` | 풋살 도트 바닥과 골대 |
| `sim/commentary.js` | 엔진 이벤트 → 중계 문장과 전술 노트 |
| `sim/assistant.js` | 조수 코치 조언, 상대 살펴보기, 추천 작전, 이길 확률 |
| `sim/charts.js`, `sim/matchReport.js` | 통계 막대·흐름·슛 지도 등 그림과 경기 후 분석 화면 |
| `sim/play/modePick.js`, `sim/modeScenes.js` | 관전/플레이 모드 고르기 카드와 시작 단추(배드민턴과 같은 파일, 테스트: `modePick.test.js`), 카드 안의 움직이는 풋살 그림 |
| `sim/matchCenter.js` | 모의경기 첫 화면: 모드 고르기, 대진, 감독할 팀, 보는 방식, 상대 살펴보기, 출전 명단 |
| `sim/roster.js` | 팀 짜기 화면, 경기 대진(홈·원정), 출전 5명·교체 명단 |
| `sim/tactics.js`, `sim/formation.js` | 팀 전술(압박·폭·공격 방향)과 시작 위치 저장(localStorage) |
| `sim/tacticsBoard.js` | 감독용 전술판: 선수·공 끌기, 달리기/패스 화살표, 장면 저장·재생, 전체 화면, 경기 시작 위치로 저장 |
| `league.js` | 모의 리그 화면. 감독이 진행하고 Firestore `config/simLeague`에 저장해 모두에게 보임 |
| `leagueCore.js`, `leagueSport.js` | 리그 계산(대진·순위·기록, 배드민턴과 같은 파일, 테스트: `leagueCore.test.js`)과 종목별 연결 |
| `coachReport.js`, `coachData.js` | 코치 리포트 화면(배드민턴과 같은 파일)과 종목별 내용(강점·키울 점·역할·연습·작전) |
| `teamBuilder.js` | 팀 자동 편성(포지션 우선·능력치 우선·밸런스형·완전 랜덤, 고정 선수 유지)과 출전 5명 고르기 (테스트: `teamBuilder.test.js`) |
| `renderGate.js` | 감독이 숫자 칸에 입력하는 동안 실시간 갱신으로 화면이 다시 그려지지 않게 미룸 |
| `attendanceDates.js` | 출석부 날짜 목록 계산 (테스트: `attendanceDates.test.js`) |
| `activityUndo.js`, `seasonDate.js`, `mangaFace.js` | 원래부터 따로 있던 도우미 (테스트: `activityUndo.test.js`) |

## 고칠 때 알아 둘 것

- 다른 파일의 값을 쓰려면 `import` 하세요. `let`으로 된 값(`db`, `auth`, 로그인 상태 등)은
  **선언한 파일 안에서만 바꿀 수 있습니다.** 다른 파일에서 바꿔야 하면 그 파일에 바꾸는 함수를 만드세요.
- 파일을 불러올 때 바로 실행되는 코드는 두지 마세요. 시작할 때 할 일은 함수로 만들어 `initApp.js`에서 부릅니다.

### 풋살·배드민턴이 함께 쓰는 파일

한쪽을 고치면 다른 저장소에도 똑같이 넣어 주세요: `sim/matchdayShell.js`, `sim/charts.js`, `sim/pixel/athleteDraw.js`·`athleteSprites.js`·`poses.js`·`posesLife.js`·`gym.js`, `sim/play/*`, `src/play.css`, `league.js`, `leagueCore.js`, `coachReport.js`
