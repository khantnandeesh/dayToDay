import { Suspense, lazy, useState } from 'react';
import { Bot, Box, ChevronsUpDown, HardDrive, Home, KeyRound, LogOut, Monitor, Moon, ScanQrCode, Search, Settings, ShieldCheck, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { CommandMenu } from '@/components/command-menu';
import { Logo } from '@/components/logo';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Kbd } from '@/components/ui/kbd';
import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarHeader, SidebarInset, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarTrigger, useSidebar } from '@/components/ui/sidebar';
import { Spinner } from '@/components/ui/spinner';
import { useAuth } from '@/context/auth';
import { MOD } from '@/lib/platform';

const ScanDialog = lazy(() => import('@/components/scan-dialog'));

const LINKS = [
  { label: 'Home', to: '/', icon: Home },
  { label: 'Vault', to: '/vault', icon: KeyRound },
  { label: 'Drive', to: '/drive', icon: HardDrive },
  { label: 'AI apps', to: '/ai', icon: Bot },
  { label: 'Settings', to: '/settings', icon: Settings },
];
const ADMIN = { label: 'Admin', to: '/admin', icon: ShieldCheck };

// Sidebar and user menu after shadcn's sidebar-07 block, without the parts this app has no use for.
export function AppShell() {
  const { user } = useAuth();
  const [searching, setSearching] = useState(false);
  const links = user.role === 'admin' ? [...LINKS, ADMIN] : LINKS;

  return (
    <SidebarProvider>
      <AppSidebar links={links} onSearch={() => setSearching(true)} />
      <SidebarInset className="min-w-0">
        <div className="flex h-12 items-center gap-2 border-b px-3 md:hidden">
          <SidebarTrigger />
          <Logo />
          <Enter3D className="ml-auto" />
        </div>
        <Suspense fallback={<div className="grid flex-1 place-items-center"><Spinner className="size-5" /></div>}>
          <Outlet />
        </Suspense>
      </SidebarInset>
      <CommandMenu open={searching} onOpenChange={setSearching} links={links} />
    </SidebarProvider>
  );
}

const Enter3D = ({ className }) => (
  <Button variant="ghost" size="sm" asChild className={className}><Link to="/3d"><Box /> Enter 3D</Link></Button>
);

function AppSidebar({ links, onSearch }) {
  const { setOpenMobile } = useSidebar();
  const { pathname } = useLocation();
  const isActive = (to) => (to === '/' ? pathname === '/' : pathname.startsWith(to));

  return (
    <Sidebar>
      <SidebarHeader>
        <div className="flex items-center justify-between">
          <Logo className="px-2 py-2" />
          <Enter3D />
        </div>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton variant="outline" onClick={onSearch} className="text-muted-foreground">
              <Search />
              Go to…
              <Kbd className="ml-auto">{MOD}K</Kbd>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarMenu>
            {links.map(({ label, to, icon: Icon }) => (
              <SidebarMenuItem key={to}>
                <SidebarMenuButton asChild isActive={isActive(to)}>
                  <NavLink to={to} onClick={() => setOpenMobile(false)}>
                    <Icon />
                    {label}
                  </NavLink>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <UserMenu />
      </SidebarFooter>
    </Sidebar>
  );
}

function UserMenu() {
  const { user, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const [scanning, setScanning] = useState(false);
  const initials = user.name.split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase();

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton size="lg">
              <Avatar className="size-8 rounded-md">
                <AvatarFallback className="rounded-md text-xs">{initials}</AvatarFallback>
              </Avatar>
              <span className="grid flex-1 text-left leading-tight">
                <span className="truncate text-sm font-medium">{user.name}</span>
                <span className="truncate text-xs text-muted-foreground">{user.email}</span>
              </span>
              <ChevronsUpDown className="ml-auto" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-(--radix-dropdown-menu-trigger-width) min-w-52" side="top" align="start">
            <DropdownMenuLabel className="text-xs text-muted-foreground">Theme</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={theme} onValueChange={setTheme}>
              <DropdownMenuRadioItem value="light">Light <Sun className="ml-auto" /></DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="dark">Dark <Moon className="ml-auto" /></DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="system">System <Monitor className="ml-auto" /></DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => setScanning(true)}>
              <ScanQrCode />
              Scan QR code
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={logout}>
              <LogOut />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Dialog open={scanning} onOpenChange={setScanning}>
          {scanning && <Suspense fallback={null}><ScanDialog close={() => setScanning(false)} /></Suspense>}
        </Dialog>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
