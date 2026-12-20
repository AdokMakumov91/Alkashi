import { Route, Routes } from 'react-router-dom';
import Demo from './pages/Demo';
import Home from './pages/Home';
import Host from './pages/Host';
import Join from './pages/Join';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/host" element={<Host />} />
      <Route path="/host/:code" element={<Host />} />
      <Route path="/join/:code" element={<Join />} />
      <Route path="/demo" element={<Demo />} />
      <Route path="*" element={<Home />} />
    </Routes>
  );
}
