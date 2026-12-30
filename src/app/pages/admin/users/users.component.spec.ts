import {ComponentFixture, TestBed} from '@angular/core/testing';
import {AlertService} from '../../../providers/alert.service';
import {AlertKind} from '../../../entities/alert';
import {provideRouter} from '@angular/router';
import {of, throwError} from 'rxjs';
import {Role, SessionService, UserService} from '@shigde/core';
import {UsersComponent} from './users.component';

describe('Admin users', () => {
  const account = {uuid: 'other', name: 'alice', email: 'alice@example.com', active: true, verified: true, role: 2,
    created_at: '2026-10-24T08:00:00Z', channel_name: 'Alice Live', channel_uuid: 'channel'};
  let alerts: jasmine.SpyObj<AlertService>;
  let service: jasmine.SpyObj<UserService>;
  function actionButton(fixture: ComponentFixture<UsersComponent>, label: string): HTMLButtonElement {
    const toggle: HTMLButtonElement = fixture.nativeElement.querySelector('[ngbDropdownToggle]');
    if (toggle.getAttribute('aria-expanded') !== 'true') toggle.click();
    fixture.detectChanges();
    return Array.from(document.querySelectorAll<HTMLButtonElement>('.admin-popup-actions button')).find(button => button.textContent?.trim() === label)!;
  }
  beforeEach(() => {
    alerts = jasmine.createSpyObj('AlertService', ['alert']);
    alerts.alert.and.returnValue(Promise.resolve());
    service = jasmine.createSpyObj('UserService', ['getAdminUsers', 'setUserActive', 'setUserRole', 'getStreamingPolicy', 'setChannelStreaming']);
    service.getAdminUsers.and.returnValue(of({users: [account, {...account, uuid: 'self', name: 'admin', verified: false, role: Role.ADMIN}], total: 63, active_total: 42}));
    service.getStreamingPolicy.and.returnValue(of({mode: 'request', publicContentEnabled: true}));
    service.setUserActive.and.returnValue(of(false));
    service.setUserRole.and.returnValue(of(1));
    TestBed.configureTestingModule({imports: [UsersComponent], providers: [provideRouter([]), {provide: AlertService, useValue: alerts},
      {provide: UserService, useValue: service},
      {provide: SessionService, useValue: {getUser: () => of({uuid: 'self'})}}
    ]});
  });

  it('shows account and channel information and protects the current account', () => {
    const fixture = TestBed.createComponent(UsersComponent);
    fixture.detectChanges();
    const rows = fixture.nativeElement.querySelectorAll('tbody tr');
    expect(rows[0].textContent).toContain('alice@example.com');
    expect(rows[0].textContent).toContain('Alice Live');
    expect(rows[0].children[3].textContent).toContain('Yes');
    expect(rows[1].children[3].textContent).toContain('No');
    expect(rows[0].querySelector('a').getAttribute('href')).toBe('/channel/channel');
    expect(rows[1].textContent).toContain('You');
    expect(rows[1].querySelector('button')).toBeNull();
  });

  it('separates page and active counts and opens actions in a body-mounted popup', () => {
    const fixture = TestBed.createComponent(UsersComponent);
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;
    expect(page.querySelector('.admin-search-group form')).not.toBeNull();
    const values = page.querySelectorAll('.admin-statistic strong');
    expect(values[0].textContent).toBe('2');
    expect(values[1].textContent).toBe('42');
    expect(page.querySelector('.admin-panel form')).toBeNull();
    expect(page.querySelector('.admin-panel-header')).toBeNull();
    expect(page.querySelector('th')?.textContent).toBe('User');
    const toggle = page.querySelector('[ngbDropdownToggle]') as HTMLButtonElement;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(actionButton(fixture, 'Block user')).toBeTruthy();
    expect(document.querySelector('.admin-popup-actions')?.closest('tbody')).toBeNull();
    expect(document.querySelector('.admin-popup-actions')?.textContent).toContain('Allow streaming');
  });

  it('marks requests compactly and provides decisions through the review popup', () => {
    service.getAdminUsers.and.returnValue(of({users: [{...account, streaming_status: 'requested'}], total: 1}));
    const fixture = TestBed.createComponent(UsersComponent);
    fixture.detectChanges();
    const status: HTMLElement = fixture.nativeElement.querySelector('[data-label="Status"]');
    expect(status.querySelector('[aria-label="Streaming request pending"]')).not.toBeNull();
    expect(status.querySelector('button')).toBeNull();
    expect(fixture.nativeElement.querySelector('[ngbDropdownToggle]').textContent).toContain('Review');
    service.setChannelStreaming.and.returnValue(of('allowed'));
    actionButton(fixture, 'Allow streaming').click();
    expect(service.setChannelStreaming).toHaveBeenCalledWith('channel', 'allowed');
  });

  it('cancels confirmation without changing an account', () => {
    const fixture = TestBed.createComponent(UsersComponent);
    fixture.detectChanges();
    actionButton(fixture, 'Block user').click();
    fixture.detectChanges();
    const cancel = document.querySelector('[aria-label="Confirm user status change"] button:last-child') as HTMLButtonElement;
    expect(document.querySelector('ngb-modal-window')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[aria-label="Confirm user status change"]')).toBeNull();
    const style = getComputedStyle(cancel);
    expect(style.color).not.toBe(style.backgroundColor);
    cancel.click();
    fixture.detectChanges();
    expect(document.querySelector('[aria-label="Confirm user status change"]')).toBeNull();
    expect(service.setUserActive).not.toHaveBeenCalled();
  });

  it('changes status only after confirmation and shows failures without changing the row', () => {
    const fixture = TestBed.createComponent(UsersComponent);
    fixture.detectChanges();
    actionButton(fixture, 'Block user').click();
    fixture.detectChanges();
    expect(service.setUserActive).not.toHaveBeenCalled();
    service.setUserActive.and.returnValue(throwError(() => new Error('unavailable')));
    (document.querySelector('[aria-label="Confirm user status change"] button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(service.setUserActive).toHaveBeenCalledWith('other', false);
    expect(fixture.componentInstance.users[0].active).toBeTrue();
    expect(alerts.alert).toHaveBeenCalledWith(AlertKind.DANGER, jasmine.stringMatching('could not be changed'));
    service.setUserActive.and.returnValue(of(false));
    (document.querySelector('[aria-label="Confirm user status change"] button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.users[0].active).toBeFalse();
    expect(actionButton(fixture, 'Activate user')).toBeTruthy();
    expect(fixture.componentInstance.activeTotal).toBe(41);
    expect(alerts.alert).toHaveBeenCalledWith(AlertKind.SUCCESS, jasmine.stringMatching('blocked'));
  });
  it('confirms promotion and demotion and leaves the role unchanged on failure', () => {
    const fixture = TestBed.createComponent(UsersComponent);
    fixture.detectChanges();
    const roleButton = (): HTMLButtonElement => actionButton(fixture, fixture.componentInstance.users[0].role === Role.ADMIN ? 'Make user' : 'Make admin');
    roleButton().click();
    fixture.detectChanges();
    expect(service.setUserRole).not.toHaveBeenCalled();
    (document.querySelector('[aria-label="Confirm role change"] button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(service.setUserRole).toHaveBeenCalledWith('other', 1);
    expect(fixture.componentInstance.users[0].role).toBe(1);
    expect(roleButton().textContent).toContain('Make user');
    service.setUserRole.and.returnValue(throwError(() => new Error('forbidden')));
    roleButton().click();
    fixture.detectChanges();
    (document.querySelector('[aria-label="Confirm role change"] button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.users[0].role).toBe(1);
    service.setUserRole.and.returnValue(of(2));
    (document.querySelector('[aria-label="Confirm role change"] button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(service.setUserRole).toHaveBeenCalledWith('other', 2);
    expect(fixture.componentInstance.users[0].role).toBe(2);
  });

});
