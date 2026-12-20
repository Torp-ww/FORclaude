/* Оригинальные векторные фигуры «Ферзя». Цвета задаются CSS-переменными --pf (заливка), --ps (контур), --ph (блик). */
(function () {
  const base = '<path d="M9.5 40h26v-3.2c0-1.6-1.2-2.8-2.8-2.8H12.3c-1.6 0-2.8 1.2-2.8 2.8z"/>';
  const sym = {
    P: '<circle cx="22.5" cy="12.5" r="5.6"/><path d="M17.6 19.8c.2 3.2 2.1 5.2 2.4 8-3.1.9-5.6 3.7-5.6 7.2h16.2c0-3.5-2.5-6.3-5.6-7.2.3-2.8 2.2-4.8 2.4-8z"/>' + base,
    R: '<path d="M12 9h4.6v3.4h3.6V9h5.6v3.4h3.6V9H33v9.2l-3.2 3.2v9l3.4 4H11.8l3.4-4v-9L12 18.2z"/><path d="M10.5 38.2h24v1.8h-24z" class="ln"/>' + base,
    B: '<circle cx="22.5" cy="8.6" r="2.7"/><path d="M22.5 11.6c-5.4 3.8-8.4 8.2-8.4 13 0 3.1 1.8 5.1 4.1 6.3-.9 1.7-2.6 2.7-4.2 3.4h17c-1.6-.7-3.3-1.7-4.2-3.4 2.3-1.2 4.1-3.2 4.1-6.3 0-4.8-3-9.2-8.4-13z"/><path d="M19.4 20.4l6.4 6.4" class="sl"/>' + base,
    N: '<path d="M12.6 35c-.4-8 2.4-13.2 7.8-16.8l-3.3-2.4-5.6 4.2-2.2-2.4 4.2-6.6 3.8-1.6 1.6-4.6 3.4 3.6c8.4.8 13.6 7.8 13.6 22.6z"/><circle cx="19.6" cy="13.4" r="1.3" class="eye"/><path d="M24 11.4c5 .6 8.6 4.2 9.4 10.6" class="sl"/>' + base,
    Q: '<circle cx="8.5" cy="13.2" r="2.5"/><circle cx="15.5" cy="8.4" r="2.5"/><circle cx="22.5" cy="6.8" r="2.5"/><circle cx="29.5" cy="8.4" r="2.5"/><circle cx="36.5" cy="13.2" r="2.5"/><path d="M8.5 15L12 24.4l3.5-14 3.5 14 3.5-15.6L26 24.4l3.5-14 3.5 14 3.5-9.4-4 17.6H12.5z"/><path d="M12 32.6h21l1.4 3.6H10.6z"/>' + base,
    K: '<path d="M20.9 3.5h3.2v3.3h3.3v3.1h-3.3v3.4h-3.2V9.9h-3.3V6.8h3.3z"/><path d="M22.5 14.2c-8 0-13.2 5-13.2 11.2 0 3.8 2.4 6.2 5 7.1h16.4c2.6-.9 5-3.3 5-7.1 0-6.2-5.2-11.2-13.2-11.2z"/><path d="M13.6 33h17.8l1.4 3.4H12.2z"/>' + base
  };
  let defs = '<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" style="position:absolute" aria-hidden="true"><defs>';
  for (const k in sym) defs += '<symbol id="pc-' + k + '" viewBox="0 0 45 45"><g class="pg">' + sym[k] + '</g></symbol>';
  defs += '</defs></svg>';
  document.body.insertAdjacentHTML('afterbegin', defs);
  window.pieceSVG = function (side, type) {
    return '<svg class="' + (side > 0 ? 'w' : 'b') + '" viewBox="0 0 45 45"><use href="#pc-' + type + '"/></svg>';
  };
})();
