import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import './assets/fonts/jjaem/jjaem-web.css';
import './index.css';
import './matchday.css';
import './play.css';

/* 게임 스크립트 이중 실행 방지: StrictMode 비활성 */
ReactDOM.createRoot(document.getElementById('root')).render(<App />);
