export function toggleTheme() {
  const dark = document.documentElement.classList.toggle('dark');
  try {
    localStorage.setItem('labo.theme', dark ? 'dark' : 'light');
  } catch {
    /* ignore */
  }
}
