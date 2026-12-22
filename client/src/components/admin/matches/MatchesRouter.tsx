import { Route, Routes } from "react-router-dom";
import MatchDetailsPage from "./MatchDetailsPage.tsx";
import MatchesListPage from "./MatchesListPage.tsx";

export default function MatchesRouter() {
  return (
    <Routes>
      <Route path="matches" element={<MatchesListPage />} />
      <Route path="matches/:id" element={<MatchDetailsPage />} />
    </Routes>
  );
}
