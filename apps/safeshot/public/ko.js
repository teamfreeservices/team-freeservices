// Korean translations for SafeShot.
window.FS_I18N = {
  dict: {
    'Blur and mosaic screenshots before you share.': '공유하기 전에 스크린샷을 블러와 모자이크로 가리세요.',
    'Everything stays on this device. Nothing is uploaded.': '모든 작업은 이 기기에만 남습니다. 아무것도 업로드되지 않습니다.',
    'Drop an image here or click to choose': '이미지를 여기에 놓거나 클릭해서 선택하세요',
    'Or paste a screenshot with Ctrl+V · then drag boxes over private parts':
      '또는 Ctrl+V로 스크린샷을 붙여넣고, 개인 정보 부분 위로 박스를 드래그하세요',
    'Choose an image file (PNG, JPG, WebP...).': '이미지 파일을 선택하세요 (PNG, JPG, WebP...).',
    'Could not read this image.': '이 이미지를 읽을 수 없습니다.',
    'Clipboard image copy is not supported here. Use Download instead.':
      '이곳에서는 클립보드 복사를 지원하지 않습니다. 대신 다운로드를 사용하세요.',
    'Copied PNG to clipboard.': 'PNG를 클립보드에 복사했습니다.',
    'Copy failed. Use Download instead.': '복사하지 못했습니다. 대신 다운로드를 사용하세요.',
    'Could not save the image.': '이미지를 저장할 수 없습니다.',
    'The browser could not encode this image.': '브라우저가 이 이미지를 인코딩할 수 없습니다.',
    'Pasted image': '붙여넣은 이미지',
    box: '박스',
    es: '',
    'Change image': '이미지 변경',
    Reset: '초기화',
    'Image preview. Draw boxes or paint with the brush to cover private parts.':
      '이미지 미리보기. 박스를 그리거나 브러시로 칠해 개인 정보 부분을 가리세요.',
    'Brush on the image to cover private parts. Pick Box to draw rectangles instead. Press Ctrl+Z or Undo to step back.':
      '이미지 위를 브러시로 칠해 개인 정보 부분을 가리세요. 대신 박스를 골라 사각형을 그려도 됩니다. Ctrl+Z나 실행 취소로 되돌리세요.',
    'Drag on the image to draw a box. Click a box to select it, drag the corner handle to resize, or press Delete to remove it. Press Ctrl+Z or Undo to step back.':
      '이미지 위를 드래그해 박스를 그리세요. 박스를 클릭해 선택하고, 모서리 손잡이를 드래그해 크기를 바꾸거나 Delete로 지우세요. Ctrl+Z나 실행 취소로 되돌리세요.',
    'Redaction tool': '가리기 도구',
    Box: '박스',
    Brush: '브러시',
    mosaic: '모자이크',
    blur: '블러',
    solid: '단색',
    Solid: '단색',
    'Brush size': '브러시 크기',
    'Blur radius': '블러 반경',
    'Mosaic block size': '모자이크 블록 크기',
    'Changes the selected box.': '선택한 박스에 적용됩니다.',
    'Used for new redactions.': '새 가리기 영역에 적용됩니다.',
    'Higher values blur more.': '값이 클수록 더 많이 흐려집니다.',
    'Higher values make bigger pixels.': '값이 클수록 픽셀이 커집니다.',
    'Changes the selected box. Higher values blur more.':
      '선택한 박스에 적용됩니다. 값이 클수록 더 많이 흐려집니다.',
    'Changes the selected box. Higher values make bigger pixels.':
      '선택한 박스에 적용됩니다. 값이 클수록 픽셀이 커집니다.',
    'Used for new redactions. Higher values blur more.': '새 가리기 영역에 적용됩니다. 값이 클수록 더 많이 흐려집니다.',
    'Used for new redactions. Higher values make bigger pixels.':
      '새 가리기 영역에 적용됩니다. 값이 클수록 픽셀이 커집니다.',
    Undo: '실행 취소',
    'Undo (Ctrl+Z)': '실행 취소 (Ctrl+Z)',
    'Clear all': '모두 지우기',
    'Delete selected': '선택 항목 삭제',
    Export: '내보내기',
    Quality: '품질',
    'Copy image': '이미지 복사',
    'Saving…': '저장 중…',
    'The saved file is rendered at full resolution (': '저장 파일은 전체 해상도(',
    ' px) with every box applied.': ' px)로 모든 박스를 적용해 만듭니다.',
    'Next step': '다음 단계',
    'Redact here, then add a frame in FrameShot or shrink size in PixelLite.':
      '여기서 가린 뒤 FrameShot에서 프레임을 추가하거나 PixelLite에서 크기를 줄이세요.',
    'Open FrameShot': 'FrameShot 열기',
    'Open PixelLite': 'PixelLite 열기',
  },
  patterns: [
    [/^Downloaded (.+)$/, '저장 완료: $1'],
    [/^Download (PNG|JPG|WEBP)$/, '$1 다운로드'],
    [/^· box (\d+) selected$/, '· $1번 박스 선택됨'],
    [/^Remove box (\d+)$/, '$1번 박스 삭제'],
    [/^· (\d+) brush strokes?$/, '· 브러시 $1획'],
  ],
}
