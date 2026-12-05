export const THEME_STORAGE_KEY = "tinytots-theme";

/**
 * Runs before first paint to prevent a light/dark flash. Kept inline and
 * dependency-free; wrapped in try/catch for privacy-restricted browsers.
 */
export const themeInitScript = `(function(){try{var key="${THEME_STORAGE_KEY}";var stored=localStorage.getItem(key);var dark=stored?stored==="dark":window.matchMedia("(prefers-color-scheme: dark)").matches;document.documentElement.classList.toggle("dark",dark);document.documentElement.style.colorScheme=dark?"dark":"light";}catch(e){}})();`;
