import {TestBed} from '@angular/core/testing';
import {AlertService} from '../../../providers/alert.service';
import {AlertKind} from '../../../entities/alert';
import {ActivatedRoute, convertToParamMap} from '@angular/router';
import {HttpErrorResponse} from '@angular/common/http';
import {BehaviorSubject, of, Subject, throwError} from 'rxjs';
import {FederationService, FollowRequest, FollowRequestPage, PollState} from '@shigde/core';
import {FederationComponent} from './federation.component';

describe('Admin Federation', () => {
  const pending: FollowRequest = {
    id: 42, activity_id: 'https://remote.example/follow/42',
    follower: {id: 'https://remote.example/actor', preferred_username: 'remote', actor_type: 'Application', domain: 'remote.example'},
    target_actor_id: 'https://local.example/federation/accounts/shig', status: 'pending',
    created_at: '2026-12-28T10:00:00Z', decided_at: null, decided_by_user_id: null, delivery: null,
  };
  const decided = (status: 'accepted' | 'rejected' = 'accepted'): FollowRequest => ({...pending, status,
    decided_at: '2026-12-28T11:00:00Z', decided_by_user_id: 1,
    delivery: {activity_id: 'https://local.example/federation/activities/42', status: 'pending', attempts: 0,
      last_http_status: null, next_attempt_at: '2026-12-28T11:00:00Z', completed_at: null},
  });
  const state = <T>(data: T): PollState<T> => ({data, loading: false, error: null, updatedAt: 1});
  let alerts: jasmine.SpyObj<AlertService>;
  let service: jasmine.SpyObj<FederationService>;
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let list: BehaviorSubject<PollState<FollowRequestPage>>;
  let detail: BehaviorSubject<PollState<FollowRequest>>;
  let component: FederationComponent;

  beforeEach(() => {
    alerts = jasmine.createSpyObj('AlertService', ['alert']);
    alerts.alert.and.returnValue(Promise.resolve());
    params = new BehaviorSubject(convertToParamMap({id: '42'}));
    list = new BehaviorSubject(state({requests: [pending], total: 1, offset: 0, limit: 50}));
    detail = new BehaviorSubject(state(pending));
    service = jasmine.createSpyObj('FederationService', ['getFollowers', 'watchPendingFollowRequests', 'watchFollowRequest', 'acceptFollowRequest', 'rejectFollowRequest']);
    service.getFollowers.and.returnValue(of({followers: [], total: 0, offset: 0, limit: 50}));
    service.watchPendingFollowRequests.and.returnValue(list);
    service.watchFollowRequest.and.returnValue(detail);
    service.acceptFollowRequest.and.returnValue(of(decided()));
    service.rejectFollowRequest.and.returnValue(of(decided('rejected')));
    TestBed.configureTestingModule({providers: [
      {provide: AlertService, useValue: alerts},
      {provide: FederationService, useValue: service}, {provide: ActivatedRoute, useValue: {paramMap: params}},
    ]});
    component = TestBed.runInInjectionContext(() => new FederationComponent());
  });

  it('loads the pending page and restores selected request details from the URL', () => {
    expect(service.getFollowers).not.toHaveBeenCalled();
    expect(service.watchPendingFollowRequests).toHaveBeenCalledWith(0);
    expect(service.watchFollowRequest).toHaveBeenCalledWith(42);
    expect(component.requests[0].follower.id).toBe('https://remote.example/actor');
    expect(component.selected?.id).toBe(42);
  });

  it('requires an explicit confirmation and allows cancellation', () => {
    component.ask('accept');
    expect(service.acceptFollowRequest).not.toHaveBeenCalled();
    component.confirmation = null;
    component.confirm();
    expect(service.acceptFollowRequest).not.toHaveBeenCalled();
  });

  it('prevents duplicate submissions and cancels earlier detail reads during a decision', () => {
    const response = new Subject<FollowRequest>();
    service.acceptFollowRequest.and.returnValue(response);
    component.ask('accept'); component.confirm(); component.confirm();
    expect(service.acceptFollowRequest).toHaveBeenCalledTimes(1);
    expect(component.saving).toBeTrue();
    expect(detail.observers.length).toBe(0);
    service.watchFollowRequest.and.returnValue(of(state(decided())));
    response.next(decided()); response.complete();
    expect(component.selected?.status).toBe('accepted');
    expect(component.selected?.delivery?.status).toBe('pending');
    detail.next(state(pending));
    expect(component.selected?.status).toBe('accepted');
    expect(component.message).toContain('decision is saved');
    expect(alerts.alert).toHaveBeenCalledWith(AlertKind.SUCCESS, component.message);
    expect(component.saving).toBeFalse();
  });

  it('uses the rejection endpoint and keeps a failed delivery separate from the decision', () => {
    const rejected = decided('rejected');
    rejected.delivery = {...rejected.delivery!, status: 'failed', attempts: 1, last_http_status: 403};
    service.watchFollowRequest.and.returnValue(of(state(rejected)));
    component.ask('reject'); component.confirm();
    expect(service.rejectFollowRequest).toHaveBeenCalledWith(42);
    expect(service.acceptFollowRequest).not.toHaveBeenCalled();
    expect(component.selected?.status).toBe('rejected');
    expect(component.selected?.delivery?.status).toBe('failed');
    expect(component.selected?.delivery?.last_http_status).toBe(403);
  });

  it('refreshes after conflicts and uncertain network outcomes without repeating the mutation', () => {
    for (const code of [409, 0]) {
      detail = new BehaviorSubject(state(pending));
      service.watchFollowRequest.and.returnValue(detail);
      component.refresh();
      service.acceptFollowRequest.and.returnValue(throwError(() => new HttpErrorResponse({status: code})));
      service.watchFollowRequest.and.returnValue(of(state(decided())));
      component.ask('accept'); component.confirm();
      expect(component.selected?.status).toBe('accepted');
      expect(component.actionError).toContain(code === 409 ? 'different decision' : 'could not be confirmed');
      expect(alerts.alert).toHaveBeenCalledWith(AlertKind.DANGER, component.actionError);
      expect(component.confirmation).toBeNull();
      expect(component.saving).toBeFalse();
    }
    expect(service.acceptFollowRequest).toHaveBeenCalledTimes(2);
  });

  it('does not replace another selected request when an older decision completes', () => {
    const response = new Subject<FollowRequest>();
    service.acceptFollowRequest.and.returnValue(response);
    component.ask('accept'); component.confirm();
    const other = {...pending, id: 43};
    service.watchFollowRequest.and.returnValue(of(state(other)));
    params.next(convertToParamMap({id: '43'}));
    response.next(decided()); response.complete();
    expect(component.selected?.id).toBe(43);
    expect(component.message).toBe('');
  });

  it('moves to an available page if the last pending entry disappears', () => {
    service.watchPendingFollowRequests.and.callFake(offset => of(state(offset === 50
      ? {requests: [], total: 1, offset: 50, limit: 50}
      : {requests: [pending], total: 1, offset: 0, limit: 50})));
    component.page(50);
    expect(service.watchPendingFollowRequests).toHaveBeenCalledWith(50);
    expect(component.offset).toBe(0);
    expect(component.requests).toEqual([pending]);
  });

  it('rejects invalid detail links and unsafe actor URLs', () => {
    const calls = service.watchFollowRequest.calls.count();
    params.next(convertToParamMap({id: 'not-an-id'}));
    expect(service.watchFollowRequest.calls.count()).toBe(calls);
    expect(component.detailError).toContain('Invalid');
    expect(component.selected).toBeNull();
    for (const url of ['javascript:alert(1)', 'data:text/html,test', 'https://user:password@example.org/actor']) {
      expect(component.actorLink(url)).toBeNull();
    }
    expect(component.actorLink(pending.follower.id)).toBe(pending.follower.id);
  });

  it('clears confirmation if another administrator has decided and releases polling on destruction', () => {
    component.ask('accept');
    detail.next(state(decided('rejected')));
    expect(component.confirmation).toBeNull();
    expect(component.selected?.status).toBe('rejected');
    TestBed.resetTestingModule();
    expect(detail.observers.length).toBe(0);
    expect(list.observers.length).toBe(0);
  });
});
