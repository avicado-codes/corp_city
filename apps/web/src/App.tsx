import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { MotionConfig } from "framer-motion";
import { Landing } from "./pages/Landing";
import { Login, Sessions } from "./pages/Account";
import { NewSession } from "./pages/NewSession";
import { SessionIndex, SessionLayout } from "./session/SessionLayout";
import { TeamPage } from "./session/TeamPage";
import { FloorPage } from "./session/FloorPage";
import { AgentPage } from "./session/AgentPage";
import { BoardPage, DeliverablePage, WorkPage } from "./session/WorkPages";
import { ChiefPage, CostsPage, MemoryPage, ReportPage } from "./session/MorePages";
import { Toasts } from "./ui/Toasts";

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<Login />} />
          <Route path="/sessions" element={<Sessions />} />
          <Route path="/new" element={<NewSession />} />
          <Route path="/s/:runId" element={<SessionLayout />}>
            <Route index element={<SessionIndex />} />
            <Route path="team" element={<TeamPage />} />
            <Route path="floor" element={<FloorPage />} />
            <Route path="agents/:agentId" element={<AgentPage />} />
            <Route path="chief" element={<ChiefPage />} />
            <Route path="work" element={<WorkPage />} />
            <Route path="work/:artifactId" element={<DeliverablePage />} />
            <Route path="board" element={<BoardPage />} />
            <Route path="memory" element={<MemoryPage />} />
            <Route path="costs" element={<CostsPage />} />
            <Route path="report" element={<ReportPage />} />
          </Route>
          {/* Old links from the first build. */}
          <Route path="/c/:runId/*" element={<OldLink />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <Toasts />
      </BrowserRouter>
    </MotionConfig>
  );
}

function OldLink() {
  const id = location.pathname.split("/")[2];
  return <Navigate to={`/s/${id}`} replace />;
}
