/* Lista de temas: portada propia; el reproductor de Spotify se carga al tocar. Lo usan la página principal y las de cada servicio. */
(function () {
  'use strict';
  // ---- Temas: portada propia; el reproductor de Spotify recién al tocar ----
  function coverFallback(img) {
    if (img.classList.contains('is-missing')) return;
    img.classList.add('is-missing');
    var f = document.createElement('span');
    f.className = 'track__fallback';
    f.setAttribute('aria-hidden', 'true');
    f.textContent = img.getAttribute('data-initial') || '';
    img.parentNode.insertBefore(f, img);
  }
  document.querySelectorAll('.track__cover').forEach(function (img) {
    img.addEventListener('error', function () { coverFallback(img); });
    if (img.complete && img.naturalWidth === 0 && img.getAttribute('src')) coverFallback(img);
  });

  document.querySelectorAll('.track').forEach(function (b) {
    b.addEventListener('click', function () {
      var title = b.querySelector('.track__title').textContent + ', ' + b.querySelector('.track__artist').textContent;
      var f = document.createElement('iframe');
      f.className = 'player';
      f.src = 'https://open.spotify.com/embed/' + b.dataset.embed + '?utm_source=generator&theme=0';
      f.height = b.dataset.h || '80';
      f.title = title;
      f.allow = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture';
      f.loading = 'eager';
      b.replaceWith(f);
    }, { once: true });
  });
})();
