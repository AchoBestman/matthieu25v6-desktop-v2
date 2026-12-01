import * as React from "react";
import {
  Link,
  Outlet,
  createRootRoute,
  useMatches,
} from "@tanstack/react-router";
import { AppSidebar } from "@/components/commons/app-sidebar";
import { SidebarInset, SidebarTrigger } from "@/components/ui/sidebar";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
} from "@/components/ui/breadcrumb";
import { menus } from "@/lib/menu";
import { ThemeToggleButton } from "@/components/buttons/heme-toggle-button";
import LangueDropdown from "@/components/commons/langue-dropdown";
import { tr } from "@/translation";
import { useLangue } from "@/context/langue-context";
import { SearchCodeIcon } from "lucide-react";
import { SearchDrawer } from "@/components/commons/search-drawer";
import "react-confirm-alert/src/react-confirm-alert.css";
import DonwloadHistoryDropdown from "@/components/commons/download-history";
import AppUpdaterDropdown from "@/components/commons/app-updater";
import useLangueUpdates from "@/hooks/use-langue-updates";
import ErrorFallback from "@/components/commons/error-fallback";
import DownloadBubble from "@/components/commons/download-bubble";
import NotificationDropdown from "@/components/commons/notification-dropdown";

export const Route = createRootRoute({
  component: RootComponent,
  errorComponent: ErrorFallback,
});

function RootComponent() {
  useLangueUpdates(); 
  const { lng } = useLangue();
  const [topMenus, setTopMenus] = React.useState(menus);
  const [isSearchOpen, setIsSearchOpen] = React.useState(false);

  // Hauteur réelle de la barre de menu, publiée en variable CSS : les en-têtes
  // collants se placent juste dessous, sans valeur écrite en dur.
  const headerRef = React.useCallback((header: HTMLElement | null) => {
    if (!header) return;
    const publish = () =>
      document.documentElement.style.setProperty(
        "--app-header-height",
        `${header.getBoundingClientRect().height}px`
      );
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(header);
    return () => observer.disconnect();
  }, []);

  const matches = useMatches();
  const isLandingPage = matches.some((match) => match.pathname === "/landing");

  React.useEffect(() => {
    setTopMenus(menus);
  }, [lng]);

  // Si c'est la landing page, on affiche juste l'Outlet sans layout
  if (isLandingPage) {
    return <Outlet />;
  }

  // Sinon, on affiche le layout complet bg-pkp-sand dark:bg-gray-800
  return (
    <React.Fragment>
      <AppSidebar />
      <SidebarInset className="bg-pkp-sand dark:bg-gray-800">
        <header ref={headerRef} className="bg-pkp-indigo sticky top-0 flex justify-between shrink-0 items-center gap-2 border-b p-4 z-1">
          <Breadcrumb>
            <BreadcrumbList>
              <BreadcrumbItem className="hidden md:block">
                {topMenus.map((menu) => (
                  <Link
                    key={menu.url}
                    to={menu.url}
                    className="[&.active]:font-bold gap-2 p-2 text-white hover:text-pkp-sand"
                  >
                    <BreadcrumbLink href={menu.url}>
                      {tr(menu.title)}
                    </BreadcrumbLink>
                  </Link>
                ))}
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
          <div className="flex items-center">
            <NotificationDropdown/>
            <AppUpdaterDropdown />
            <DonwloadHistoryDropdown />
            <SearchCodeIcon
              onClick={() => setIsSearchOpen(true)}
              className="m-2 p-1 cursor-pointer text-gray-500 transition-colors bg-white border border-gray-200 rounded-full hover:text-dark-900 h-8 w-8 hover:bg-gray-100 hover:text-gray-700 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white"
            />
            <SidebarTrigger className="cursor-pointer text-gray-500 transition-colors bg-white border border-gray-200 rounded-full hover:text-dark-900 h-8 w-8 hover:bg-gray-100 hover:text-gray-700 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white" />
            <ThemeToggleButton />
            <LangueDropdown />
          </div>
        </header>

        <div className="flex flex-1 flex-col gap-4 p-4">
          <Outlet />
        </div>
      </SidebarInset>
      {/* composant Search */}
      <SearchDrawer
        open={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
      />
      <DownloadBubble />
      {/* <TanStackRouterDevtools /> */}
    </React.Fragment>
  );
}
