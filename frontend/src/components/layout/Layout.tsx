import { Outlet } from 'react-router-dom';
import Sidebar from './Sidebar';
import MobileNav from './MobileNav';
import Header from './Header';
import { useMediaQuery } from '@/hooks/useMediaQuery';

export default function Layout() {
  const isMobile = useMediaQuery('(max-width: 768px)');

  return (
    <div className="relative flex h-screen overflow-hidden bg-[#fdfbf9] dark:bg-[#0c0a09] text-stone-900 dark:text-stone-100 selection:bg-teal-600 selection:text-white transition-colors duration-200">
      {/* Ambient floating blur blobs from design code */}
      <div aria-hidden className="pointer-events-none fixed inset-0 -z-0 overflow-hidden">
        <div className="absolute -top-24 left-[38%] size-80 rounded-full bg-amber-200/40 dark:bg-amber-900/15 blur-3xl animate-float" />
        <div className="absolute top-10 right-[-6rem] size-96 rounded-full bg-sky-200/40 dark:bg-sky-900/15 blur-3xl animate-float [animation-delay:-3s]" />
        <div className="absolute bottom-[-8rem] right-[20%] size-96 rounded-full bg-emerald-200/40 dark:bg-emerald-900/15 blur-3xl animate-float [animation-delay:-6s]" />
        <div className="absolute bottom-10 left-[-6rem] size-72 rounded-full bg-rose-200/40 dark:bg-rose-900/15 blur-3xl animate-float [animation-delay:-4s]" />
      </div>

      {!isMobile && <Sidebar />}
      <div className="flex flex-col flex-1 overflow-hidden relative z-10">
        <Header />
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 md:p-8 pb-24 md:pb-8">
          <Outlet />
        </main>
      </div>
      {isMobile && <MobileNav />}
    </div>
  );
}
