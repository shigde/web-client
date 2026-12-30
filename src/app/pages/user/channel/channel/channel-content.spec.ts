import {BehaviorSubject, Subject, of} from 'rxjs';
import {ChannelPage} from './channel-content-page';
import {ChannelContentPage, ChannelContentService, UserService} from '@shigde/core';
import {TestBed} from '@angular/core/testing';
import {DestroyRef} from '@angular/core';
import {ChannelComponent} from './channel.component';

type Item = {uuid: string};

describe('Server-paginated channel lists', () => {
  it('fetches the next cursor and appends results without duplicate cards', () => {
    const requests: (string | null)[] = [];
    const load = (cursor: string | null) => {
      requests.push(cursor);
      return of(cursor ? {items: [{uuid: 'second'}, {uuid: 'third'}], nextCursor: null}
        : {items: [{uuid: 'first'}, {uuid: 'second'}], nextCursor: 'next-page'});
    };
    const page = new ChannelPage(load, () => {});
    page.reset();
    page.more();
    page.more();
    expect(requests).toEqual([null, 'next-page']);
    expect(page.items.map(item => item.uuid)).toEqual(['first', 'second', 'third']);
    expect(page.nextCursor).toBeNull();
  });

  it('cancels a replaced search and ignores its late response', () => {
    const oldRequest = new Subject<ChannelContentPage<Item>>();
    const newRequest = new Subject<ChannelContentPage<Item>>();
    let calls = 0;
    const page = new ChannelPage(() => ++calls === 1 ? oldRequest : newRequest, () => {});
    page.reset();
    page.reset();
    oldRequest.next({items: [{uuid: 'stale'}], nextCursor: 'old'});
    expect(page.items).toEqual([]);
    newRequest.next({items: [{uuid: 'current'}], nextCursor: null});
    expect(page.items.map(item => item.uuid)).toEqual(['current']);
    expect(oldRequest.observed).toBeFalse();
  });

  it('retains existing cards and the cursor after a failed Load more, allowing retry', () => {
    const requests: Subject<ChannelContentPage<Item>>[] = [];
    const page = new ChannelPage(() => {
      const request = new Subject<ChannelContentPage<Item>>(); requests.push(request); return request;
    }, () => {});
    page.reset();
    requests[0].next({items: [{uuid: 'first'}], nextCursor: 'next'});
    page.more();
    page.more();
    expect(requests.length).toBe(2);
    requests[1].error(new Error('offline'));
    expect(page.items.map(item => item.uuid)).toEqual(['first']);
    expect(page.nextCursor).toBe('next');
    expect(page.error).toBeTrue();
    page.more();
    requests[2].next({items: [{uuid: 'second'}], nextCursor: null});
    expect(page.items.length).toBe(2);
    expect(page.error).toBeFalse();
  });

  it('clears private results and cancels outstanding requests on context changes', () => {
    const request = new Subject<ChannelContentPage<Item>>();
    const page = new ChannelPage(() => request, () => {});
    page.reset();
    page.invalidate();
    request.next({items: [{uuid: 'private'}], nextCursor: 'private-cursor'});
    expect(page.items).toEqual([]);
    expect(page.nextCursor).toBeNull();
    expect(page.loaded).toBeFalse();
  });

  it('uses bounded pages and loads past streams only on expansion, including after a search change', async () => {
    const empty = {items: [], nextCursor: null};
    const service = {
      getStreams: jasmine.createSpy('getStreams').and.returnValue(of(empty)),
      getReplays: jasmine.createSpy('getReplays').and.returnValue(of(empty)),
      getOwnedReplays: jasmine.createSpy('getOwnedReplays').and.returnValue(of(empty)),
      getOwnedStreams: jasmine.createSpy('getOwnedStreams').and.returnValue(of(empty)),
    };
    TestBed.configureTestingModule({providers: [
      {provide: ChannelContentService, useValue: service},
      {provide: UserService, useValue: {watchMyStreamingPolicy: () => of({data: {canStream: true}})}}
    ]});
    const component = TestBed.runInInjectionContext(() => new ChannelComponent(
      {} as any, {fetch: () => new Subject()} as any,
      {loadReplayDefault: () => false} as any, {alert: () => {}} as any,
      {snapshot: {params: {channelUuid: 'channel'}, queryParamMap: {get: () => null}}} as any,
      {markForCheck: () => {}} as any,
      {getUser: () => new BehaviorSubject({uuid: 'owner', channel_uuid: 'channel'})} as any,
      TestBed.inject(DestroyRef)
    ));
    expect(service.getStreams.calls.allArgs().map(args => args[1].limit)).toEqual([3, 3]);
    expect(service.getReplays.calls.mostRecent().args[1].limit).toBe(3);
    expect(service.getOwnedStreams).not.toHaveBeenCalled();
    component.onTabChange('streams');
    expect(service.getStreams.calls.mostRecent().args[1].limit).toBe(12);
    component.onTabChange('replays');
    expect(service.getOwnedReplays.calls.mostRecent().args[1].limit).toBe(12);
    expect(service.getOwnedStreams).not.toHaveBeenCalled();
    component.onTabChange('dashboard');
    expect(component.dashboardSection).toBe('streams');
    expect(component.dashboardSections[0].id).toBe('streams');
    expect(service.getOwnedStreams.calls.mostRecent().args[1].limit).toBe(12);
    service.getOwnedStreams.calls.reset();
    expect(component.dashboardSections.map(section => section.label)).toEqual(['Manage streams', 'Streaming settings']);
    component.selectDashboardSection('settings');
    expect(component.dashboardSection).toBe('settings');
    expect(service.getOwnedStreams).not.toHaveBeenCalled();
    component.selectDashboardSection('streams');
    expect(component.dashboardSection).toBe('streams');
    expect(service.getOwnedStreams.calls.allArgs().map(args => args[1].filter)).toEqual(['programme']);
    expect(service.getOwnedStreams.calls.mostRecent().args[1].limit).toBe(12);
    component.onPastStreamsToggle(true);
    expect(service.getOwnedStreams.calls.mostRecent().args[1].filter).toBe('past');
    expect(service.getOwnedStreams.calls.mostRecent().args[1].limit).toBe(12);
    component.onPastStreamsToggle(false);
    service.getOwnedStreams.calls.reset();
    component.setDashboardQuery('concert');
    await new Promise(resolve => setTimeout(resolve, 350));
    expect(service.getOwnedStreams.calls.allArgs().map(args => args[1].filter)).toEqual(['programme']);
    component.onPastStreamsToggle(true);
    expect(service.getOwnedStreams.calls.mostRecent().args[1]).toEqual({limit: 12, filter: 'past', q: 'concert', cursor: null});
  });
});
