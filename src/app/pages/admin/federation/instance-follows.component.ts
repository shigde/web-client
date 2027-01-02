import {HttpClient} from '@angular/common/http';
import {Component, inject} from '@angular/core';
import {AsyncPipe} from '@angular/common';
import {RouterLink, RouterLinkActive, RouterOutlet} from '@angular/router';
import {ParameterService, PollingService} from '@shigde/core';
import {map} from 'rxjs';

@Component({
  selector: 'app-admin-instance-follows',
  imports: [AsyncPipe, RouterLink, RouterLinkActive, RouterOutlet],
  templateUrl: './instance-follows.component.html',
})
export class InstanceFollowsComponent {
  private readonly http = inject(HttpClient);
  private readonly params = inject(ParameterService);
  readonly counts = inject(PollingService).watch({
    key: 'admin-federation-instance-follow-counts',
    intervalMs: 5000,
    requiresSession: true,
    load: context => this.http.get<{data: {inbox: number; outbox: number}}>(
      `${this.params.API_PREFIX}/admin/federation/instance-follows/counts`, {context},
    ).pipe(map(response => response.data)),
  });
}
