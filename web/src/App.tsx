import { AnimatePresence, motion } from "framer-motion";
import { lazy, Suspense } from "react";
import { Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { AppLayout } from "./components/layout/AppLayout";
import { PublicLayout } from "./components/layout/PublicLayout";
import { Spinner } from "./components/ui";
import { useAuth } from "./lib/auth";


const Home = lazy(() => import("./pages/public/Home"));
const Tournaments = lazy(() => import("./pages/public/Tournaments"));
const TournamentDetail = lazy(() => import("./pages/public/TournamentDetail"));
const Players = lazy(() => import("./pages/public/Players"));
const PlayerProfile = lazy(() => import("./pages/public/PlayerProfile"));
const Organizations = lazy(() => import("./pages/public/Organizations"));
const OrganizationProfile = lazy(() => import("./pages/public/OrganizationProfile"));
const Leaderboards = lazy(() => import("./pages/public/Leaderboards"));
const MatchPage = lazy(() => import("./pages/public/MatchPage"));
const About = lazy(() => import("./pages/public/About"));
const Contact = lazy(() => import("./pages/public/Contact"));
const Market = lazy(() => import("./pages/public/Market"));
const MarketDetail = lazy(() => import("./pages/public/MarketDetail"));
const Selling = lazy(() => import("./pages/app/Selling"));
const MarketOrders = lazy(() => import("./pages/app/MarketOrders"));
const OrderPage = lazy(() => import("./pages/app/MarketOrders").then((m) => ({ default: m.OrderPage })));
const ResetPassword = lazy(() => import("./pages/auth/ResetPassword"));
const Settings = lazy(() => import("./pages/app/Settings"));
const Academy = lazy(() => import("./pages/public/Academy"));
const AcademyArticle = lazy(() => import("./pages/public/Academy").then((m) => ({ default: m.AcademyArticle })));
const AcademyManage = lazy(() => import("./pages/app/AcademyManage"));
const AdminPlatform = lazy(() => import("./pages/admin/AdminPlatform"));
const Roadmap = lazy(() => import("./pages/public/Roadmap"));
const NotFound = lazy(() => import("./pages/public/NotFound"));
const Login = lazy(() => import("./pages/auth/Login"));
const Register = lazy(() => import("./pages/auth/Register"));
const ForgotPassword = lazy(() => import("./pages/auth/ForgotPassword"));

const Dashboard = lazy(() => import("./pages/app/Dashboard"));
const MyProfile = lazy(() => import("./pages/app/MyProfile"));
const MyTeams = lazy(() => import("./pages/app/MyTeams"));
const TeamDetail = lazy(() => import("./pages/app/TeamDetail"));
const MyTournaments = lazy(() => import("./pages/app/MyTournaments"));
const Notifications = lazy(() => import("./pages/app/Notifications"));
const OrganizerHub = lazy(() => import("./pages/app/OrganizerHub"));
const CreateTournament = lazy(() => import("./pages/app/CreateTournament"));
const IdentityCard = lazy(() => import("./pages/app/IdentityCard"));
const Achievements = lazy(() => import("./pages/app/Achievements"));
const TrustPassport = lazy(() => import("./pages/app/TrustPassport"));
const AdminModeration = lazy(() => import("./pages/admin/AdminModeration"));
const Tryouts = lazy(() => import("./pages/app/Tryouts"));
const Availability = lazy(() => import("./pages/app/Availability"));
const Network = lazy(() => import("./pages/app/Network"));
const Contracts = lazy(() => import("./pages/app/Contracts"));
const ContractDetail = lazy(() => import("./pages/app/Contracts").then((m) => ({ default: m.ContractDetail })));
const Disputes = lazy(() => import("./pages/app/Disputes"));
const DisputeDetail = lazy(() => import("./pages/app/Disputes").then((m) => ({ default: m.DisputeDetail })));
const AdminDispute = lazy(() => import("./pages/admin/AdminDispute"));
const PrivacySettings = lazy(() => import("./pages/app/PrivacySettings"));
const Recruitment = lazy(() => import("./pages/public/Recruitment"));
const RecruitmentDetail = lazy(() => import("./pages/public/RecruitmentDetail"));
const OrganizationSettings = lazy(() => import("./pages/app/OrganizationSettings"));

const AdminOverview = lazy(() => import("./pages/admin/AdminOverview"));
const AdminUsers = lazy(() => import("./pages/admin/AdminUsers"));
const AdminOrganizations = lazy(() => import("./pages/admin/AdminOrganizations"));
const AdminTournaments = lazy(() => import("./pages/admin/AdminTournaments"));
const AdminAuditLogs = lazy(() => import("./pages/admin/AdminAuditLogs"));

const Fallback = () => (
  <div className="flex min-h-[40vh] items-center justify-center">
    <Spinner className="size-7" />
  </div>
);

function RequireAuth() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <Fallback />;
  if (!user) return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />;
  return <Outlet />;
}

function RequirePermission({ permission }: { permission: string }) {
  const { can } = useAuth();
  if (!can(permission)) return <Navigate to="/dashboard" replace />;
  return <Outlet />;
}

function GuestOnly() {
  const { user, loading } = useAuth();
  if (loading) return <Fallback />;
  if (user) return <Navigate to="/dashboard" replace />;
  return <Outlet />;
}

/** Page transition wrapper: keyed by pathname so each navigation animates, kept short for performance. */
function Transition({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div key={pathname} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

export default function App() {
  return (
    <Suspense fallback={<Fallback />}>
      <Routes>
        <Route element={<PublicLayout />}>
          <Route index element={<Home />} />
          <Route path="tournaments" element={<Tournaments />} />
          <Route path="tournaments/:slug" element={<TournamentDetail />} />
          <Route path="matches/:id" element={<MatchPage />} />
          <Route path="players" element={<Players />} />
          <Route path="players/:username" element={<PlayerProfile />} />
          <Route path="id/:key" element={<PlayerProfile />} />
          <Route path="recruitment" element={<Recruitment />} />
          <Route path="recruitment/:id" element={<RecruitmentDetail />} />
          <Route path="organizations" element={<Organizations />} />
          <Route path="organizations/:slug" element={<OrganizationProfile />} />
          <Route path="leaderboards" element={<Leaderboards />} />
          <Route path="about" element={<About />} />
          <Route path="contact" element={<Contact />} />
          <Route path="roadmap" element={<Roadmap />} />
          <Route path="market" element={<Market />} />
          <Route path="market/:id" element={<MarketDetail />} />
          <Route path="marketplace" element={<Navigate to="/market" replace />} />
          <Route path="academy" element={<Academy />} />
          <Route path="academy/:slug" element={<AcademyArticle />} />
          <Route element={<GuestOnly />}>
            <Route path="login" element={<Login />} />
            <Route path="register" element={<Register />} />
            <Route path="forgot-password" element={<ForgotPassword />} />
            <Route path="reset-password" element={<ResetPassword />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Route>

        <Route element={<RequireAuth />}>
          <Route element={<AppLayout />}>
            <Route path="dashboard" element={<Transition><Dashboard /></Transition>} />
            <Route path="profile" element={<Transition><MyProfile /></Transition>} />
            <Route path="teams" element={<Transition><MyTeams /></Transition>} />
            <Route path="teams/:id" element={<Transition><TeamDetail /></Transition>} />
            <Route path="my-tournaments" element={<Transition><MyTournaments /></Transition>} />
            <Route path="notifications" element={<Transition><Notifications /></Transition>} />
            <Route path="tryouts" element={<Transition><Tryouts /></Transition>} />
            <Route path="calendar" element={<Transition><Availability /></Transition>} />
            <Route path="network" element={<Transition><Network /></Transition>} />
            <Route path="settings" element={<Transition><Settings /></Transition>} />
            <Route path="academy-manage" element={<Transition><AcademyManage /></Transition>} />
            <Route path="market/selling" element={<Transition><Selling /></Transition>} />
            <Route path="market/orders" element={<Transition><MarketOrders /></Transition>} />
            <Route path="market/orders/:id" element={<Transition><OrderPage /></Transition>} />
            <Route path="contracts" element={<Transition><Contracts /></Transition>} />
            <Route path="contracts/:id" element={<Transition><ContractDetail /></Transition>} />
            <Route path="disputes" element={<Transition><Disputes /></Transition>} />
            <Route path="disputes/:id" element={<Transition><DisputeDetail /></Transition>} />
            <Route path="privacy" element={<Transition><PrivacySettings /></Transition>} />
            <Route path="identity" element={<Transition><IdentityCard /></Transition>} />
            <Route path="achievements" element={<Transition><Achievements /></Transition>} />
            <Route path="trust" element={<Transition><TrustPassport /></Transition>} />
            <Route path="organization" element={<Transition><OrganizationSettings /></Transition>} />
            <Route element={<RequirePermission permission="tournament:create" />}>
              <Route path="organizer" element={<Transition><OrganizerHub /></Transition>} />
              <Route path="organizer/new" element={<Transition><CreateTournament /></Transition>} />
            </Route>
            <Route element={<RequirePermission permission="admin:access" />}>
              <Route path="admin" element={<Transition><AdminOverview /></Transition>} />
              <Route path="admin/users" element={<Transition><AdminUsers /></Transition>} />
              <Route path="admin/organizations" element={<Transition><AdminOrganizations /></Transition>} />
              <Route path="admin/tournaments" element={<Transition><AdminTournaments /></Transition>} />
              <Route path="admin/disputes/:id" element={<Transition><AdminDispute /></Transition>} />
              <Route path="admin/platform" element={<Transition><AdminPlatform /></Transition>} />
              <Route path="admin/audit-logs" element={<Transition><AdminAuditLogs /></Transition>} />
            </Route>
            <Route element={<RequirePermission permission="mod:review" />}>
              <Route path="admin/moderation" element={<Transition><AdminModeration /></Transition>} />
            </Route>
          </Route>
        </Route>
      </Routes>
    </Suspense>
  );
}
