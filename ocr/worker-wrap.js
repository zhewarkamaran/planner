/* Plnner OCR worker wrapper: language data is shipped as base64 JSON (a servable type);
   requests for *.traineddata(.gz) are answered from those files, then the stock tesseract.js worker runs. */
(function () {
  'use strict';
  var realFetch = self.fetch.bind(self);
  self.fetch = function (url, opts) {
    var u = String(url && url.url ? url.url : url);
    var m = u.match(/([A-Za-z_]+)\.traineddata(\.gz)?(\?.*)?$/);
    if (!m) return realFetch(url, opts);
    var jsonUrl = u.replace(/[^/]*$/, m[1] + '.traineddata.json');
    return realFetch(jsonUrl).then(function (r) {
      if (!r.ok) throw new Error('language data ' + r.status);
      return r.json();
    }).then(function (j) {
      var bin = atob(j.b64), a = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
      return new Response(a, { status: 200, headers: { 'Content-Type': 'application/octet-stream' } });
    });
  };
  importScripts('worker.min.js');
})();
