import { useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Dashboard } from './components/Dashboard';
import { ArticlePage } from './components/ArticlePage';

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

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Dashboard theme={theme} onToggleTheme={toggleTheme} />} />
        <Route path="/history" element={<Dashboard theme={theme} onToggleTheme={toggleTheme} />} />
        <Route path="/instruments" element={<Dashboard theme={theme} onToggleTheme={toggleTheme} />} />
        <Route path="/instruments/:symbol" element={<Dashboard theme={theme} onToggleTheme={toggleTheme} />} />
        <Route path="/settings" element={<Dashboard theme={theme} onToggleTheme={toggleTheme} />} />
        <Route path="/article/:id" element={<ArticlePage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
