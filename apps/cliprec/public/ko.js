// Korean translations for ClipRec.
window.FS_I18N = {
  dict: {
    '100% local': '100% 로컬',
    'Record a tab, window or screen': '탭, 창 또는 화면 녹화',
    'Save it as MP4 or WebM, or export a small GIF. Recording stays on this device. Nothing is uploaded.':
      'MP4 또는 WebM으로 저장하거나 작은 GIF로 내보내세요. 녹화 파일은 이 기기에만 머물며 아무것도 업로드하지 않습니다.',
    'Ready to record': '녹화할 준비 완료',
    'No time limit. Pause and resume anytime.': '시간 제한이 없습니다. 언제든 일시정지하고 다시 시작하세요.',
    'Start recording': '녹화 시작',
    '1. Press Start and pick a browser tab, a window or the whole screen.':
      '1. 시작을 누르고 브라우저 탭, 창 또는 전체 화면을 고르세요.',
    '2. Tab or screen audio is included if you tick the share-audio box in the picker.':
      '2. 선택 창에서 소리 공유를 체크하면 탭이나 화면 소리도 함께 녹음됩니다.',
    '3. Press Stop, or use the browser bar, to finish. Then download the file.':
      '3. 중지를 누르거나 브라우저 표시줄을 사용해 끝내세요. 그런 다음 파일을 다운로드하세요.',
    PAUSED: '일시정지',
    REC: '녹화',
    'Paused. Resume or stop the recording.': '일시정지됨. 녹화를 다시 시작하거나 중지하세요.',
    'Recording in progress…': '녹화 중…',
    Pause: '일시정지',
    Resume: '다시 시작',
    Stop: '중지',
    'Download .': '다운로드 .',
    'First 6 seconds, max 480px wide, 10 fps': '처음 6초, 최대 너비 480px, 10 fps',
    'Making GIF…': 'GIF 만드는 중…',
    'Export GIF': 'GIF 내보내기',
    'Record again': '다시 녹화',
    'GIF preview of the recording': '녹화 영상의 GIF 미리보기',
    'GIF ready: first 6 seconds, max 480px wide, 10 fps.':
      'GIF 준비 완료: 처음 6초, 최대 너비 480px, 10 fps.',
    'Download .gif': '다운로드 .gif',
    'Tips: recording a': '팁: ',
    tab: '탭을',
    'gives the cleanest picture. A tab that is hidden may pause its own drawing. GIF export is limited to short clips to keep files small.':
      '녹화하면 화면이 가장 깔끔합니다. 숨겨진 탭은 자체 그리기를 멈출 수 있습니다. GIF 내보내기는 파일을 작게 유지하려고 짧은 영상으로 제한됩니다.',
    'The video has no picture.': '영상에 화면이 없습니다.',
    'Canvas is not available.': '캔버스를 사용할 수 없습니다.',
    'Encoding GIF…': 'GIF 인코딩 중…',
    'Preparing…': '준비 중…',
    'No video was recorded. Press Start and pick a tab, window or screen.':
      '녹화된 영상이 없습니다. 시작을 누르고 탭, 창 또는 화면을 고르세요.',
    'This browser cannot record the screen. Use Chrome, Edge, Firefox or Safari on a computer.':
      '이 브라우저는 화면을 녹화할 수 없습니다. 컴퓨터에서 Chrome, Edge, Firefox 또는 Safari를 사용하세요.',
    'Screen share was cancelled or blocked. Press Start again and pick a tab, window or screen.':
      '화면 공유가 취소되었거나 차단되었습니다. 시작을 다시 누르고 탭, 창 또는 화면을 고르세요.',
    'Recording stopped because of a browser error.': '브라우저 오류로 녹화가 멈췄습니다.',
    'Could not stop the recording cleanly.': '녹화를 깔끔하게 중지하지 못했습니다.',
    'unknown error': '알 수 없는 오류',
  },
  patterns: [
    [/^Capturing frame (\d+) of (\d+)…$/, '프레임 $1/$2 캡처 중…'],
    [/^Could not start capture: (.+)$/, '화면 캡처를 시작하지 못했습니다: $1'],
    [/^GIF export failed: (.+)$/, 'GIF 내보내기 실패: $1'],
  ],
}
