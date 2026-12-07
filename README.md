# 충현복지관 출석 사이트 · GitHub 자동 배포

기관 GitHub 저장소의 main 브랜치에 수정 내용을 저장하면 Cloudflare Workers Builds가 검사하고 새 사이트에 자동 배포합니다.

- 사이트 이름 기본값: chunghyun-attendance
- 사이트 주소: 기관 Cloudflare 계정에서 첫 배포 후 생성되는 workers.dev 주소
- 공동 자료·출결·실적: 기존 Google Sheets + Apps Script
- 사진 축소본: 비공개 Google Drive 폴더 또는 기관 공유 드라이브 폴더
- 배포 대상: dist 안의 화면·폰트·로고만
- D1 바인딩이나 사이트 서버용 비밀번호 설정은 없습니다.

코드와 설정 파일은 준비되어 있습니다. 기관 GitHub/Cloudflare 계정의 실제 저장소 생성·연결·배포는 아직 실행하지 않았습니다.

## 처음 설정하는 순서

### 1. 기관 GitHub 저장소 만들기

기관 공유 GitHub 계정으로 로그인해 New repository를 누릅니다. 저장소 이름은 chunghyun-attendance, 공개 범위는 Private을 권장합니다. 기관 관리 기준에 따라 소유자를 선택합니다.

Add file → Upload files에서 이 프로젝트 폴더의 **내용 전체**를 올립니다. ZIP 파일 자체를 올리는 방식이 아닙니다. 저장소 첫 화면에 package.json, wrangler.jsonc, site, scripts, apps-script, tests가 바로 보여야 합니다. `.github` 폴더도 포함합니다. main 브랜치에 Commit changes를 누릅니다.

폰트 파일도 모두 필요합니다. 비밀번호·공휴일 키·Google 시트 자료·실제 사진 원본·JSON 자료 백업은 저장소에 넣지 않습니다. 이 패키지에는 운영 자료와 기관 사진이 포함되어 있지 않습니다.

### 2. 기관 Cloudflare에서 새 GitHub 연결 사이트 만들기

Workers & Pages → Create application → GitHub 저장소 연결을 선택합니다. 기관 공유 GitHub 계정으로 이 저장소를 선택합니다. GitHub 권한 연결은 기관 담당자가 확인합니다.

아래 값을 사용합니다.

| 설정 | 값 |
| --- | --- |
| Worker / 프로젝트 이름 | chunghyun-attendance |
| 저장소 | 기관계정/chunghyun-attendance |
| Production branch | main |
| Root directory | 저장소 최상위 / 또는 빈칸 |
| Build command | npm run validate |
| Deploy command | npx wrangler deploy |
| Build variable NODE_VERSION | 24 |

자동 의존성 설치는 기본값을 사용합니다. Wrangler는 package-lock.json에 고정되어 있습니다. 이름을 바꾸면 wrangler.jsonc의 name도 실제 프로젝트 이름과 같게 바꿉니다. 비운영 브랜치 자동 배포는 처음에는 끄고 main만 연결합니다.

Save and Deploy를 누릅니다. 첫 연결 후에는 main 변경마다 자동 배포됩니다. GitHub Actions의 Check website도 별도로 검사하지만, 실제 배포는 Cloudflare Builds에서 수행합니다. 배포 명령 앞의 Build command가 테스트와 빌드를 실행하므로 검사 실패 시 배포 단계로 진행하지 않습니다.

Cloudflare가 GitHub 저장소를 직접 읽는 방식입니다. GitHub Secrets에 Cloudflare API 토큰을 복사할 필요가 없습니다. Cloudflare가 자체 배포에 사용하는 권한은 최초 연결 화면에서 설정합니다.

### 3. 새 사이트 주소를 Google에 등록

첫 배포가 완료되면 새 사이트의 기본 주소를 복사합니다. 주소 뒤에 / 또는 #kiosk를 붙이지 않습니다.

Apps Script → 프로젝트 설정 → 스크립트 속성 → SITE_ORIGINS를 다음 형태로 저장합니다. 아래 예시 주소를 실제 생성된 주소로 바꿉니다.

```json
["https://chunghyun-attendance.기관하위도메인.workers.dev"]
```

이전에 접속하던 주소도 당분간 사용할 경우 기존 주소와 새 주소를 배열에 함께 둘 수 있습니다. 현재 요청은 새 사이트 사용을 기준으로 합니다.

SITE_ORIGINS 값만 변경하는 것은 새 웹앱 버전을 만들지 않아도 다음 요청에서 읽습니다. 서버 코드를 함께 바꾸었다면 Apps Script의 기존 배포를 새 버전으로 업데이트합니다.

site/google-config.js에는 사용 중인 공개 Apps Script /exec 주소가 이미 들어 있습니다. 주소가 변경되는 경우에만 따옴표 안의 webAppUrl 값을 수정해 Commit합니다. // 뒤에 붙이면 주석이 되어 연결되지 않습니다.

### 4. 확인

새 사이트에서 관리자 로그인을 합니다. 기존 공동 저장소가 연결되면 기존 참여자·소속·일정·출결을 불러옵니다. 저장소를 다시 초기화하거나 기존 시트를 비울 필요는 없습니다.

새 Google 시트를 처음 연결해 아직 운영 자료가 없는 경우에는 화면 맨 위의 ‘현재 자료로 공유 저장소 시작’을 먼저 실행합니다. 관리자 로그인만으로 공동 저장소가 자동 초기화되지는 않습니다. 최초 준비를 마친 다음 사진과 배너를 등록하세요. 기존 운영 자료가 있으면 이 작업을 반복하지 않습니다.

검수용 참여자로 출석 → 실적 1행 → 같은 영역 중복 방지 → 결석 정정 시 실적 취소 → 다른 기기에서도 같은 결과 표시 순서로 확인합니다. 이 패키지를 로컬에서 검사했지만 기관 계정 자동 배포와 새 주소의 Google 연결은 최초 설정 후 확인이 필요합니다.

## 이후 수정 방법

### 기관 공용 사진 폴더

사진은 방문자별 개인 폴더가 아니라 Apps Script 속성 `PHOTOS_FOLDER_ID`가 지정한 폴더에 모입니다. 웹앱은 배포 계정으로 실행하며, 이 계정에 대상 폴더의 파일 추가·읽기 권한이 필요합니다. 폴더를 인터넷에 공개할 필요는 없습니다.

공유 드라이브를 사용하는 경우 최신 `SharedServer.gs`를 적용하고 Apps Script 편집기의 **서비스 + → Drive API → v3 → 추가**를 진행합니다. 식별자는 `Drive`입니다. 신규 설치는 제공된 `appsscript.json`의 고급 서비스 설정으로도 활성화할 수 있습니다. 표준 Google Cloud 프로젝트를 별도로 연결한 경우 해당 프로젝트에서도 Drive API를 사용 설정해야 합니다.

`PHOTOS_FOLDER_ID`에는 폴더 주소 마지막의 ID만 넣습니다. 서버 코드를 수정했으므로 **배포 → 배포 관리 → 기존 웹앱 수정 → 새 버전 → 배포**가 필요합니다. 기존 `/exec` 주소는 유지합니다. 홈페이지 파일을 바꿀 필요는 없습니다.

폴더 변경 후 새로 등록하는 사진부터 새 폴더에 저장됩니다. 기존 사진은 저장된 파일 ID로 계속 읽으므로 이전 파일을 삭제하거나 이동하지 않습니다. 공용 폴더에 수동으로 넣은 사진이 참여자에게 자동 배정되지는 않습니다. 사진 연결은 홈페이지의 참여자 수정에서 진행합니다.

GitHub에서 수정할 파일 선택 → 연필(Edit) → 수정 → Commit changes(main) 순서입니다. Cloudflare Builds에서 Success가 나오면 사이트를 새로고침합니다. 더 큰 변경은 브랜치와 Pull Request로 검토한 뒤 main에 합칩니다.

| 바꾸려는 것 | 수정 위치 / 방법 |
| --- | --- |
| 프로그램·참여자·출결·일정·배너 사진·배너 문구 | 운영 사이트 관리자 화면에서 변경, GitHub 배포 불필요 |
| 디자인·화면 배치·새 기능 | site 안의 JS·CSS·HTML 수정 후 Commit |
| 색상·여백·글자 스타일 | site/styles.css, admin.css, usability.css, typography.css 등 |
| Google 웹앱 주소 | site/google-config.js의 webAppUrl 따옴표 안 |
| Google 처리 규칙 / 서버 함수 | apps-script 수정 후 Apps Script에도 적용, 기존 배포 새 버전 업데이트 |
| API 키·직원 비밀번호·시트 ID | Apps Script 스크립트 속성에서만 설정 |

GitHub 자동 배포는 홈페이지 파일을 반영합니다. apps-script 폴더의 변경을 Google 서버에 자동 업로드하지는 않습니다. 기존에 작동하는 Google 설정은 그대로 유지합니다.

실적 출력 탭이 아직 없으면 서버의 비공개 `configurePerformanceSheets_(예상_스프레드시트_ID)`로 연결을 준비할 수 있습니다. 편집기에서만 임시 실행 함수를 만들어 호출하고 실행 후 제거합니다. 이 함수는 연결된 시트 ID와 공동 자료 존재 여부를 먼저 확인하고, 실제 소속 ID로 `SHEET_TAB_MAP`을 채웁니다. 기존 매핑을 유지하고 매핑이 없는 소속은 `소속 이름 실적 기록` 탭을 생성합니다. 모든 대상 탭의 헤더를 검사한 뒤 쓰며 기존 자료나 사진은 초기화하지 않습니다. 연결 후 `flushSharedReportQueue_`가 대기 실적을 전송합니다. 프로그램 미배정으로 실적이 생성되지 않은 출석은 별도로 점검해야 합니다.

## 소속 이름 변경과 참여자 이동

홈페이지 운영 관리에서 소속 이름을 바꾸면 연결된 기존 시트의 이름도 `새 소속명 실적 기록`으로 바뀝니다. `SHEET_TAB_MAP`은 자동 갱신되며 `REPORT_TAB_REGISTRY`에 시트 고유 ID와 이전 탭 이름을 보관해 기존 실적의 취소·재전송 연결을 유지합니다. 기존 행이나 수기 열은 그대로 둡니다. 다른 탭과 이름이 겹치거나 시트에서 쓸 수 없는 이름이면 저장을 중단하고 안내합니다. 직접 Google 시트에서 탭 이름을 바꾸는 대신 홈페이지 소속 관리에서 수정하세요.

참여자 수정의 소속 선택을 바꾸면 현재 명단은 새 소속으로 옮겨집니다. 이동 전 날짜의 출결과 실적은 당시 소속에 보존됩니다. 이미 출석한 당일은 출석 당시 소속을 유지하고 다음 운영일부터 새 소속을 사용합니다. 개별 프로그램 배정은 소속 이동과 독립적으로 유지되며, 소속 기준 일정은 적용일의 소속으로 참여 대상을 결정합니다. 이미 생성된 실적을 과거의 다른 소속 탭으로 일괄 이동하지 않습니다.

## 폴더 구조

### 프로그램 운영과 직원별 업무

- **프로그램 관리 → 프로그램 일정 → 날짜별 일괄 휴강**에서 휴강할 회차를 고릅니다. **시간표 → 직원별 시간표**에서 프로그램을 누르면 시간·장소·진행 직원을 당일에만 변경할 수 있습니다. 당일 변경은 이미 생성된 실적을 기본으로 보존합니다. 이미 출석한 사람의 자동 실적까지 바꿔야 할 때만 재계산을 선택합니다.
- 매월 첫째 수요일 13시 이후 프로그램은 자동으로 시간표와 신규 실적에서 제외합니다. 13시를 지나는 오전 프로그램은 13시까지 표시합니다.
- **출결 관리 → 프로그램별 출결·실적**에서 날짜와 진행 직원을 선택하면 프로그램별로 회차, 참여자, 시트 반영 상태가 보입니다. 조기 귀가는 해당 오후 회차의 불참만 정정합니다. 대체 참여를 기록한 뒤 원래 회차에서 빠졌다면 불참으로 정정합니다. 실적 시트는 한 사람·하루·같은 영역을 한 행으로 집계합니다.
- 기존 관리자 비밀번호로 로그인합니다. **대시보드 → 담당 직원 오늘 업무**에서 직원을 선택해 사례관리 참여자와 진행 일정을 확인합니다.
- 같은 항목을 먼저 수정한 직원이 있으면 **저장 내용 비교**에서 저장된 내용과 내 입력을 비교합니다. 재시도할 필드만 선택할 수 있습니다.

### 프로젝트 파일

```text
site/                  실제 수정할 홈페이지 원본
apps-script/           Google 서버 코드 사본, dist에 포함되지 않음
scripts/               검사·빌드·로컬 미리보기
tests/                 출석·시간표·실적·사진·Google 통신 검사
.github/workflows/     GitHub 코드 검사
docs/                  최초 연결과 운영 설명
package.json           실행 명령
package-lock.json      배포 도구 버전 고정
wrangler.jsonc         정적 파일 자동 배포 설정
dist/                  빌드 결과, GitHub에 올리지 않음
```

## 컴퓨터에서 수정하고 확인할 때

Node.js 24 이상이 있으면 INSTALL.cmd를 한 번 실행해 도구를 설치합니다. START-LOCAL.cmd로 http://127.0.0.1:4182 를 열 수 있습니다. 로컬에서 Google 공동 저장까지 연결하려면 SITE_ORIGINS에 해당 로컬 주소도 추가해야 합니다. 같은 Google 저장소를 연결하면 로컬의 출결 변경도 공동 저장소에 반영되므로 검수용 시트를 사용합니다.

명령어 사용 시 npm ci → npm run validate → npm run dev 순서입니다. 수정은 site에서 하고, dist는 빌드로 생성합니다. scripts/build.mjs는 이 프로젝트의 dist만 재생성합니다.

## 오류가 나면

| 증상 | 확인할 곳 |
| --- | --- |
| Worker name mismatch | wrangler.jsonc name과 Cloudflare 프로젝트 이름 |
| package.json을 찾지 못함 | 저장소 최상위에 파일 업로드, Root directory 확인 |
| npm 또는 Node 버전 오류 | Build variable NODE_VERSION=24, package-lock.json 포함 |
| 코드 변경 후 반영 안 됨 | main에 Commit했는지, Cloudflare Builds의 최근 결과와 Build command 확인 |
| Google 연결 오류 | 새 사이트 주소를 SITE_ORIGINS JSON 배열에 등록했는지 확인 |
| 웹앱 주소 오류 | site/google-config.js의 webAppUrl 값이 비어 있지 않은지 확인 |
| 사진 저장 시 최초 준비 필요 | 관리자 로그인 후 화면 맨 위의 공동 저장소 시작 버튼 확인 |
| 사진 저장 시 관리자 인증 만료 | 관리자 재로그인 후 저장, 선택한 사진은 이동 전까지 현재 편집 화면에 유지 |

## 공식 문서

- 새 Worker GitHub 연결: https://developers.cloudflare.com/workers/ci-cd/builds/
- 빌드·배포 명령 설정: https://developers.cloudflare.com/workers/ci-cd/builds/configuration/
- 정적 파일 배포: https://developers.cloudflare.com/workers/static-assets/get-started/
- Google 서버 버전 관리: https://developers.google.com/apps-script/concepts/deployments
