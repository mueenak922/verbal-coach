import { NavLink, Route, Routes } from 'react-router-dom'
import Home from './pages/Home.jsx'
import Library from './pages/Library.jsx'
import Passage from './pages/Passage.jsx'
import Vocab from './pages/Vocab.jsx'
import Progress from './pages/Progress.jsx'
import { useProgress, stats } from './lib/progress.js'
import InstallButton from './components/InstallButton.jsx'
import LimitsBar from './components/LimitsBar.jsx'

export default function App() {
  const s = stats(useProgress())
  return (
    <div className="app">
      <header className="topbar">
        <NavLink to="/" className="brand">
          <span className="logo">V</span>
          <span>Verbal<b>Coach</b></span>
        </NavLink>
        <nav>
          <NavLink to="/" end>Home</NavLink>
          <NavLink to="/library">Passages</NavLink>
          <NavLink to="/vocab">Word Bank{s.due > 0 && <span className="pill">{s.due}</span>}</NavLink>
          <NavLink to="/progress">Progress</NavLink>
        </nav>
        <InstallButton />
        <div className="streak" title="Daily streak">🔥 {s.streak}</div>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/library" element={<Library />} />
          <Route path="/passage/:id" element={<Passage />} />
          <Route path="/vocab" element={<Vocab />} />
          <Route path="/progress" element={<Progress />} />
          <Route path="*" element={<div className="card">Page not found.</div>} />
        </Routes>
      </main>
      <LimitsBar />
      <footer>
        Passages from <a href="https://www.thehindu.com/opinion/editorial/" target="_blank" rel="noreferrer">The Hindu</a>,{' '}
        <a href="https://www.theguardian.com/news/series/the-long-read" target="_blank" rel="noreferrer">The Guardian Long Read</a> &{' '}
        <a href="https://aeon.co/essays" target="_blank" rel="noreferrer">Aeon</a> for personal learning ·
        Questions by Groq + Gemini · Built with Supabase + Vercel
      </footer>
    </div>
  )
}
