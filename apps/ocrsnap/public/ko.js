// Korean translations for OCRSnap.
window.FS_I18N = {
  dict: {
    '100% local': '100% 로컬',
    'Copy the text out of any image': '이미지에서 글자를 그대로 꺼내세요',
    'Drop a screenshot or a photo. The text inside it becomes normal, copyable text. Korean and English are supported. The picture stays on this device. Nothing is uploaded.':
      '스크린샷이나 사진을 넣으세요. 안에 있는 글자가 복사할 수 있는 일반 텍스트로 바뀝니다. 한국어와 영어를 지원합니다. 사진은 이 기기에만 남습니다. 아무것도 업로드되지 않습니다.',
    'Drop an image here': '이미지를 여기에 놓으세요',
    'PNG, JPG, WebP or BMP. You can also paste a screenshot with Ctrl+V. Clear, straight text gives the best result.':
      'PNG, JPG, WebP, BMP. Ctrl+V로 스크린샷을 붙여 넣어도 됩니다. 글자가 또렷하고 반듯할수록 결과가 좋습니다.',
    'Choose an image': '이미지 선택',
    Language: '언어',
    'Korean + English': '한국어 + 영어',
    English: '영어',
    Korean: '한국어',
    Change: '바꾸기',
    Clear: '지우기',
    'Image with sensitive parts covered': '민감한 부분을 가린 이미지',
    'Image to read': '읽을 이미지',
    'Auto-mask sensitive info': '민감한 정보 자동 가리기',
    'Black box': '검은 상자',
    Mosaic: '모자이크',
    email: '이메일',
    phone: '전화번호',
    'ID number': '신분증 번호',
    account: '계좌번호',
    'No phone numbers, account numbers, ID numbers or emails were found.':
      '전화번호, 계좌번호, 신분증 번호, 이메일을 찾지 못했습니다.',
    'Download masked PNG': '가린 PNG 다운로드',
    'Reading…': '읽는 중…',
    'Read again': '다시 읽기',
    'Extract text': '글자 추출',
    'Engine and language data load from the internet once, then are cached.':
      '엔진과 언어 데이터는 처음 한 번만 인터넷에서 내려받고, 그다음에는 캐시됩니다.',
    'Working…': '작업 중…',
    'Reading the text…': '글자를 읽는 중…',
    'Loading language data (first time only)…': '언어 데이터를 불러오는 중 (처음 한 번만)…',
    'Loading the OCR engine…': 'OCR 엔진을 불러오는 중…',
    'Starting the OCR engine…': 'OCR 엔진을 시작하는 중…',
    'Starting…': '시작 중…',
    Text: '텍스트',
    Confidence: '정확도',
    'The text from your image will appear here. You can edit it before copying.':
      '이미지에서 읽은 글자가 여기에 나타납니다. 복사하기 전에 고칠 수 있습니다.',
    'No text was found in this image. Try a sharper image or a different language.':
      '이 이미지에서 글자를 찾지 못했습니다. 더 선명한 이미지나 다른 언어로 해 보세요.',
    'Copied': '복사됨',
    'Copy text': '텍스트 복사',
    'Download .txt': '텍스트(.txt) 다운로드',
    'Clear text': '텍스트 지우기',
    'Please pick an image file (PNG, JPG, WebP or BMP).': '이미지 파일을 고르세요 (PNG, JPG, WebP, BMP).',
    'Could not read the image.': '이미지를 읽을 수 없습니다.',
    'Could not make the masked image.': '가린 이미지를 만들 수 없습니다.',
    'Could not save the masked image.': '가린 이미지를 저장할 수 없습니다.',
    'unknown error': '알 수 없는 오류',
    'Tip: straight screenshots give the best results. For photos, crop closer to the text first. OCR can make small mistakes on blurry text, handwriting or fancy fonts.':
      '팁: 반듯한 스크린샷이 가장 좋은 결과를 줍니다. 사진은 먼저 글자 가까이 잘라 보세요. 흐린 글자, 손글씨, 장식 글꼴에서 OCR이 작은 실수를 할 수 있습니다.',
  },
  patterns: [
    [
      /^Found (\d+) sensitive items? \(([^)]*)\)\. The preview is covered\. Download it to share safely\.$/,
      '민감한 항목 $1개 발견 ($2). 미리보기가 가려졌습니다. 안전하게 공유하려면 다운로드하세요.',
    ],
    [
      /^Found (\d+) sensitive items? \(([^)]*)\)\. Tick the box to cover them\.$/,
      '민감한 항목 $1개 발견 ($2). 가리려면 상자를 선택하세요.',
    ],
    [/^(\d+) characters$/, '$1자'],
    [
      /^Text extraction failed: (.*)\. The OCR engine loads from the internet the first time\. Check your connection and try again\.$/,
      '글자 추출에 실패했습니다: $1. OCR 엔진은 처음 한 번 인터넷에서 불러옵니다. 연결을 확인하고 다시 시도하세요.',
    ],
  ],
}
