import {ActivatedRoute} from '@angular/router';
import {TestBed} from '@angular/core/testing';
import {of} from 'rxjs';
import {FederationService} from '@shigde/core';
import {ServerDiscoveryComponent} from './server-discovery.component';

describe('Admin server discovery', () => {
  let service: jasmine.SpyObj<FederationService>;
  let component: ServerDiscoveryComponent;

  beforeEach(() => {
    service = jasmine.createSpyObj('FederationService', ['searchServer', 'watchFollowing']);
    service.watchFollowing.and.returnValue(of({
      data: {following: [], offset: 0, next_offset: null},
      loading: false, error: null, updatedAt: 1,
    }));
    TestBed.configureTestingModule({providers: [
      {provide: FederationService, useValue: service},
      {provide: ActivatedRoute, useValue: {snapshot: {data: {}}}},
    ]});
    component = TestBed.runInInjectionContext(() => new ServerDiscoveryComponent());
  });

  it('shows the server returned for a domain lookup', () => {
    const server = {name: 'Example server', domain: 'example.org'};
    service.searchServer.and.returnValue(of(server));

    component.searchServer('example.org');

    expect(service.searchServer).toHaveBeenCalledWith('example.org');
    expect(component.foundServer).toEqual(server);
    expect(component.serverSearchLoading).toBeFalse();
  });

  it('passes a handle to federation search and exposes the resolved actor', () => {
    const actor = {
      name: 'alice', domain: 'example.org', handle: 'alice@example.org',
      actor_id: 'https://example.org/users/alice',
    };
    service.searchServer.and.returnValue(of(actor));
    component.searchServer(actor.handle);

    expect(service.searchServer).toHaveBeenCalledWith(actor.handle);
    expect(component.foundServer).toEqual(actor);
  });
});
