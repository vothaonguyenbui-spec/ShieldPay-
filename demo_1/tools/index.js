'use strict';
// Dựng mọi ảnh trong assets/shieldy/. Bấm vào một hình để tải về.
document.fonts.load("800 80px 'Be Vietnam Pro'", 'CÔNG AN').then(() => {
  const studio = new ShieldyStudio();
  studio.gl.setPixelRatio(1);
  window.shots = {
    ...Object.fromEntries(Object.keys(ShieldyArt.MOODS).map(m => [m, ShieldyScene.still(studio, m)])),
    ...Object.fromEntries(Object.keys(ShieldyScene.ALL).map(n => ['canh-' + n, ShieldyScene.render(studio, n)]))
  };
  for (const [name, src] of Object.entries(shots)) {
    const a = document.createElement('a');
    a.href = src;
    a.download = name + '.webp';
    a.innerHTML = `<img src="${src}" alt="${name}" style="width:100%">`;
    document.getElementById('out').append(a);
  }
});
