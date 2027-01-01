// Korean translations for BgClear.
window.FS_I18N = {
  dict: {
    '100% local': '100% 로컬',
    'Remove the background from a photo': '사진 배경 지우기',
    'Pick a picture with a person or an object. An AI model runs in your browser and saves a PNG with a clear background. No sign-up. Photos never leave this device.':
      '사람이나 물건이 있는 사진을 고르세요. AI 모델이 브라우저에서 실행되어 배경이 투명한 PNG를 저장합니다. 가입이 필요 없습니다. 사진은 이 기기를 떠나지 않습니다.',
    'Drop a photo here': '여기에 사진을 놓으세요',
    'PNG, JPG or WebP. You can also paste a screenshot with Ctrl+V. Works best with a clear subject, like a person, product or pet.':
      'PNG, JPG 또는 WebP. Ctrl+V로 스크린샷을 붙여넣어도 됩니다. 사람, 제품, 반려동물처럼 대상이 또렷한 사진이 가장 잘 됩니다.',
    'Choose an image': '이미지 고르기',
    'Change image': '이미지 바꾸기',
    Clear: '지우기',
    Original: '원본',
    Result: '결과',
    'Background removed': '배경이 지워진 이미지',
    'Working…': '작업 중…',
    'The first run downloads the model (about 40 MB). Later runs are much faster.':
      '처음 실행할 때 모델(약 40 MB)을 내려받습니다. 그다음부터는 훨씬 빠릅니다.',
    'The cut-out picture will appear here with a transparent background.':
      '배경이 투명한 결과 사진이 여기에 나타납니다.',
    'Removing background…': '배경을 지우는 중…',
    'Remove background': '배경 지우기',
    'Runs offline after the model is downloaded. Nothing is uploaded.':
      '모델을 내려받은 뒤에는 오프라인으로 작동합니다. 아무것도 업로드하지 않습니다.',
    'Download PNG': 'PNG 다운로드',
    'Transparent PNG ·': '투명 PNG ·',
    'Tip: the first run downloads the AI model, so give it a moment. After that it is cached and runs fully on this device. To get a cleaner cut, use a photo with one clear subject and a simple background.':
      '팁: 처음 실행할 때 AI 모델을 내려받으므로 잠시 기다리세요. 그 뒤에는 캐시되어 전부 이 기기에서 실행됩니다. 더 깔끔하게 자르려면 대상이 하나이고 배경이 단순한 사진을 쓰세요.',
    'Please pick an image file (PNG, JPG or WebP).': '이미지 파일을 고르세요 (PNG, JPG 또는 WebP).',
    'Loading the AI model…': 'AI 모델을 내려받는 중…',
    'Removing the background on this device…': '이 기기에서 배경을 지우는 중…',
    'unknown error': '알 수 없는 오류',
  },
  patterns: [
    [
      /^Could not remove the background: (.+)\. The AI model downloads from the internet on the first run\. Check your connection and try again\.$/,
      '배경을 지우지 못했습니다: $1. AI 모델은 처음 실행할 때 인터넷에서 내려받습니다. 연결을 확인하고 다시 시도하세요.',
    ],
    [/^Working on this device… (\d+)%$/, '이 기기에서 작업 중… $1%'],
  ],
}
