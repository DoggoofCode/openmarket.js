import { useState, useEffect } from 'react';
import { Dashboard } from './components/Dashboard';

type Theme = 'dark' | 'light';

export function App() {
  const [theme, setTheme] = useState<Theme>(() => {
    return (localStorage.getItem('om-theme') as Theme) ?? 'light';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme((t) => {
      const next: Theme = t === 'dark' ? 'light' : 'dark';
      localStorage.setItem('om-theme', next);
      return next;
    });
  };

  return <Dashboard theme={theme} onToggleTheme={toggleTheme} />;
}
