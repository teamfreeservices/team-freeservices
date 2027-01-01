// Korean translations for ColorPick.
window.FS_I18N = {
  dict: {
    '100% local': '100% 로컬',
    'Pick any color and get every code': '색을 고르고 모든 코드를 받으세요',
    'Click a spot on an image or use the screen eyedropper. Copy the HEX, RGB, HSL and closest Tailwind color at once, then try a matching palette below. Images stay on this device.':
      '이미지의 한 점을 클릭하거나 화면 스포이드를 쓰세요. HEX, RGB, HSL, 가장 가까운 Tailwind 색상을 한 번에 복사한 뒤 아래에서 어울리는 팔레트를 써 보세요. 이미지는 이 기기를 떠나지 않습니다.',
    'Pick from an image': '이미지에서 색 뽑기',
    'Drop an image here': '여기에 이미지를 놓으세요',
    'PNG, JPG, WebP or GIF. You can also paste a screenshot with Ctrl+V. Then click any spot to read its color.':
      'PNG, JPG, WebP, GIF. Ctrl+V로 스크린샷을 붙여넣어도 됩니다. 그다음 아무 곳이나 클릭하면 색을 읽습니다.',
    'Choose an image': '이미지 선택',
    'Image to pick colors from': '색을 뽑을 이미지',
    '· Click the image to pick a color': '· 이미지를 클릭해 색을 고르세요',
    Change: '변경',
    Remove: '제거',
    'Selected color': '선택한 색',
    'Pick a color anywhere on your screen': '화면 어디에서나 색을 뽑으세요',
    'The screen picker works in Chrome, Edge and Opera': '화면 스포이드는 Chrome, Edge, Opera에서 작동합니다',
    'Pick from screen': '화면에서 뽑기',
    'Color box': '색상 상자',
    'Choose a color': '색 선택',
    'The screen picker works in Chrome, Edge and Opera. In other browsers, pick from an image or use the color box.':
      '화면 스포이드는 Chrome, Edge, Opera에서 작동합니다. 다른 브라우저에서는 이미지에서 뽑거나 색상 상자를 쓰세요.',
    'HEX color code': 'HEX 색상 코드',
    Copied: '복사됨',
    Copy: '복사',
    'exact match': '정확히 일치',
    'Copy the Tailwind color name': 'Tailwind 색 이름 복사',
    'Tailwind shows the closest color from the default palette. An exact match means it is the same color.':
      'Tailwind는 기본 팔레트에서 가장 가까운 색을 보여 줍니다. 정확히 일치하면 같은 색입니다.',
    'Suggested palettes': '추천 팔레트',
    'Built from': '기준 색',
    '. Click any color to copy its code and use it as the new base.':
      '. 색을 클릭하면 코드를 복사하고 새 기준 색으로 씁니다.',
    Complementary: '보색',
    'Opposite on the color wheel': '색상환에서 반대편',
    'Split complementary': '분할 보색',
    'A softer contrast pair': '부드러운 대비 조합',
    Triadic: '삼각 배색',
    'Three even points on the wheel': '색상환을 셋으로 나눈 색',
    Analogous: '유사색',
    'Neighbors on the color wheel': '색상환에서 이웃한 색',
    'Tints & shades': '명도 단계',
    'The same hue, lighter and darker': '같은 색조의 밝고 어두운 색',
    'Tip: click the image for an exact pixel color, or use the screen picker to grab a color from any window. All colors and palettes are calculated in your browser.':
      '팁: 이미지를 클릭하면 정확한 픽셀 색을 얻고, 화면 스포이드로 어느 창에서나 색을 뽑을 수 있습니다. 모든 색과 팔레트는 브라우저에서 계산합니다.',
    'Please pick an image file (PNG, JPG, WebP or GIF).': '이미지 파일을 선택하세요(PNG, JPG, WebP, GIF).',
    'Could not read this image.': '이 이미지를 읽을 수 없습니다.',
    'Canvas is not available in this browser.': '이 브라우저에서는 캔버스를 쓸 수 없습니다.',
  },
  patterns: [
    [/^(\d+)×(\d+) · Click the image to pick a color$/, '$1×$2 · 이미지를 클릭해 색을 고르세요'],
    [/^Selected color (#[0-9a-fA-F]+)$/, '선택한 색 $1'],
    [/^nearest ≈ (#[0-9a-fA-F]+)$/, '가까운 색 ≈ $1'],
    [/^Built from (#[0-9A-Fa-f]+)\. Click any color to copy its code and use it as the new base\.$/, '$1에서 만들었습니다. 색을 클릭하면 코드를 복사하고 새 기준 색으로 씁니다.'],
    [/^Copy (#[0-9A-Fa-f]+)$/, '$1 복사'],
  ],
}
