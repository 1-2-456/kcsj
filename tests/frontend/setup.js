/**
 * Vitest 前端测试 setup —— 补齐 jsdom 缺失的浏览器能力
 */
if (typeof window !== 'undefined') {
  window.requestAnimationFrame = function (callback) {
    callback(Date.now());
    return 1;
  };
  window.cancelAnimationFrame = function () {};
  if (typeof window.scrollTo !== 'function') {
    window.scrollTo = function () {};
  }
}
