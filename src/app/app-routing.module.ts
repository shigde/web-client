import {InstanceFollowsComponent} from './pages/admin/federation/instance-follows.component';
import {MessagesComponent} from './pages/messages/messages.component';
import {UsersComponent as AdminUsersComponent} from './pages/admin/users/users.component';
import {FederationComponent} from './pages/admin/federation/federation.component';
import {ServerDiscoveryComponent} from './pages/admin/federation/server-discovery.component';
import {AdminLayoutComponent} from './pages/admin/admin-layout.component';
import {StreamingSettingsComponent as AdminStreamingSettingsComponent} from './pages/admin/settings/streaming-settings.component';
import {NgModule} from '@angular/core';
import {RouterModule, Routes} from '@angular/router';
import {DashboardComponent} from './pages/dashboard/dashboard.component';
import {DashboardComponent as AdminDashboardComponent} from './pages/admin/dashboard/dashboard.component';
import {UserAccessGuard} from './guards/user-access-guard.service';
import {LobbyEntryComponent} from './pages/lobby-entry/lobby-entry.component';
import {lobbyLeaveGuard} from './guards/lobby-leave.guard';
import {AdminAccessGuard} from './guards/admin-access-guard.service';
import {streamingPermissionGuard} from './guards/streaming-permission-guard.service';
import {publicDashboardGuard} from './guards/public-dashboard-guard.service';

import {
  ActivateAccountComponent, DeviceCameraClosedComponent, DeviceCameraComponent, ForgotPasswordComponent,
  ForgotPasswordMailComponent, LoginComponent, SignupComponent,
} from './pages/auth';
import {SettingsComponent} from './pages/user/settings/settings.component';
import {ChannelComponent} from './pages/user/channel/channel/channel.component';
import {EditChannelComponent} from './pages/user/channel/edit-channel/edit-channel.component';
import {EditStreamComponent} from './pages/user/stream/edit-stream/edit-stream.component';
import {StreamComponent} from './pages/user/stream/stream/stream.component';

const routes: Routes = [
  {path: '', redirectTo: '/dashboard', pathMatch: 'full'},
  {path: 'dashboard', component: DashboardComponent, canActivate: [publicDashboardGuard]},
  {
    path: 'admin', component: AdminLayoutComponent, canActivate: [AdminAccessGuard],
    children: [
      {path: '', redirectTo: 'users', pathMatch: 'full'},
      {path: 'dashboard', redirectTo: 'monitoring', pathMatch: 'full'},
      {path: 'users', component: AdminUsersComponent, canActivate: [AdminAccessGuard]},
      {path: 'federation', redirectTo: 'federation/instance-follows', pathMatch: 'full'},
      {path: 'federation/instance-follows', component: InstanceFollowsComponent, children: [
        {path: '', redirectTo: 'instances', pathMatch: 'full'},
        {path: 'instances', component: ServerDiscoveryComponent, data: {federationView: 'instances'}},
        {path: 'inbox', component: FederationComponent, data: {embedded: true}},
        {path: 'inbox/:id', component: FederationComponent, data: {embedded: true}},
        {path: 'outbox', component: ServerDiscoveryComponent, data: {federationView: 'outgoing', embedded: true}},
      ]},
      {path: 'federation/server-discovery', redirectTo: 'federation/instance-follows/instances'},
      {path: 'federation/following', redirectTo: 'federation/instance-follows/instances'},
      {path: 'federation/followers', redirectTo: 'federation/instance-follows/instances'},
      {path: 'federation/follow-requests/:id', redirectTo: 'federation/instance-follows/inbox/:id'},
      {path: 'federation/follow-requests', redirectTo: 'federation/instance-follows/inbox'},
      {path: 'federation/outgoing-requests', redirectTo: 'federation/instance-follows/outbox'},
      {path: 'settings/streaming', component: AdminStreamingSettingsComponent, canActivate: [AdminAccessGuard]},
      {path: 'monitoring', component: AdminDashboardComponent, canActivate: [AdminAccessGuard]},
    ],
  },
  {path: 'messages', component: MessagesComponent, canActivate: [UserAccessGuard]},
  {path: 'settings', component: SettingsComponent, canActivate: [UserAccessGuard]},
  {path: 'channel/:channelUuid', component: ChannelComponent},
  {path: 'channel/:channelUuid/edit', component: EditChannelComponent, canActivate: [UserAccessGuard]},
  {path: 'stream/new', component: EditStreamComponent, canActivate: [UserAccessGuard, streamingPermissionGuard]},
  {path: 'stream/:streamUuid', component: StreamComponent},
  {path: 'video/:streamUuid', component: StreamComponent, data: {type: 'video'}},
  {path: 'stream/:streamUuid/edit', component: EditStreamComponent, canActivate: [UserAccessGuard]},
  {path: 'channel/:channelUuid/stream/:streamUuid/lobby', component: LobbyEntryComponent, canActivate: [UserAccessGuard, streamingPermissionGuard], canDeactivate: [lobbyLeaveGuard]},
  {path: 'login', component: LoginComponent},
  {path: 'camera', component: DeviceCameraComponent, data: {deviceSession: true}},
  {path: 'camera/closed', component: DeviceCameraClosedComponent, data: {deviceSession: true}},
  {path: 'forgotPasswordMail', component: ForgotPasswordMailComponent},
  {path: 'forgotPassword/:token', component: ForgotPasswordComponent},
  {path: 'signup', component: SignupComponent},
  {path: 'activateAccount/:token', component: ActivateAccountComponent}
];

@NgModule({
  imports: [
    RouterModule.forRoot(routes)
  ],
  exports: [RouterModule]
})
export class AppRoutingModule {
}
