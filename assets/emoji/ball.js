/* ==========================================================================
   Google Noto Emoji ⚽ (26bd) 官方贴图
   和猪用的是同一套 Noto 素材（font.gstatic.com/s/e/notoemoji/latest/26bd/512.png），
   只是猪是 Lottie 动画、球是静态矢量图，所以这里直接当图片用。

   加载后先缩到 256×256 存进离屏 canvas：球在画面上只有 40~60 像素，
   每帧让浏览器把 512 的原图临时降采样会发虚，先缩一次边缘更利落。
   ========================================================================== */
window.BALLART = (() => {
  const TAU = Math.PI * 2;
  const art = { ready: false, src: null };

  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, 256, 256);
    art.src = c;
    art.ready = true;
  };
  img.src = 'assets/emoji/ball.png';

  /* 贴图本身画满整张画布（黑白五边形球体贴着边缘），
     所以给个半径就能直接落位，不用再算内边距。 */
  art.draw = (g, x, y, r, rot) => {
    g.save();
    g.translate(x, y);
    if (rot) g.rotate(rot);
    if (art.ready) {
      g.imageSmoothingQuality = 'high';
      g.drawImage(art.src, -r, -r, r * 2, r * 2);
    } else {
      // 图还没解码完的那一两帧：先画个白圆顶着，避免闪一下空白
      g.fillStyle = '#fdfdfd';
      g.beginPath();
      g.arc(0, 0, r, 0, TAU);
      g.fill();
    }
    g.restore();
  };

  return art;
})();
