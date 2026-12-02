import { Routes, Route } from 'react-router-dom';

import Landing from './pages/Landing';
import Login from './pages/Login';
import Register from './pages/Register';
import RequireAuth from './components/RequireAuth';
import AppLayout from './components/AppLayout';
import Dashboard from './pages/learner/Dashboard';
import LearnScreen from './pages/learner/LearnScreen';
import Progress from './pages/learner/Progress';
import Practice from './pages/learner/Practice';
import Exam from './pages/learner/Exam';
import Classes from './pages/teacher/Classes';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route element={<RequireAuth />}>
        <Route element={<AppLayout />}>
          <Route path="/home" element={<Dashboard />} />
          <Route path="/progress" element={<Progress />} />
          <Route path="/exam" element={<Exam />} />
        </Route>
        <Route path="/learn" element={<LearnScreen />} />
        <Route path="/practice" element={<Practice />} />
      </Route>
      <Route element={<RequireAuth roles={['teacher', 'admin']} />}>
        <Route element={<AppLayout />}>
          <Route path="/teacher/classes" element={<Classes />} />
        </Route>
      </Route>
    </Routes>
  );
}

