// Runs before first paint so a saved theme never flashes the other one. Light is the default; dark is opt-in.
document.documentElement.dataset.theme = 'light';
try { if (localStorage.getItem('theme') === 'dark') document.documentElement.dataset.theme = 'dark'; } catch { /* storage unavailable */ }
