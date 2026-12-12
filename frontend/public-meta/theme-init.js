(function () {
  try {
    var saved = localStorage.getItem('eltor-coptic-theme');
    var theme = saved === 'light' || saved === 'dark'
      ? saved
      : (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
    document.documentElement.dataset.theme = theme;
    if (theme === 'light') {
      var meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', '#f5f7fb');
    }
  } catch (error) {
    document.documentElement.dataset.theme = 'dark';
  }
})();
