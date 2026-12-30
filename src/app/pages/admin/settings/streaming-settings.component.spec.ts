import {TestBed} from '@angular/core/testing';
import {of, Subject, throwError} from 'rxjs';
import {UserService} from '@shigde/core';
import {AlertService} from '../../../providers/alert.service';
import {AlertKind} from '../../../entities/alert';
import {StreamingSettingsComponent} from './streaming-settings.component';

describe('Immediate server settings', () => {
  let service: jasmine.SpyObj<UserService>;
  let alerts: jasmine.SpyObj<AlertService>;
  let component: StreamingSettingsComponent;

  beforeEach(() => {
    service = jasmine.createSpyObj('UserService', ['getStreamingPolicy', 'setStreamingPolicy', 'setPublicContentEnabled']);
    service.getStreamingPolicy.and.returnValue(of({mode: 'request', publicContentEnabled: false}));
    alerts = jasmine.createSpyObj('AlertService', ['alert']);
    alerts.alert.and.returnValue(Promise.resolve());
    TestBed.configureTestingModule({providers: [
      {provide: UserService, useValue: service}, {provide: AlertService, useValue: alerts},
    ]});
    component = TestBed.runInInjectionContext(() => new StreamingSettingsComponent());
  });

  it('initializes the controls without writing the loaded settings back', () => {
    component.ngOnInit();
    expect(component.modeControl.value).toBe('request');
    expect(component.publicContentControl.value).toBeFalse();
    expect(component.modeControl.enabled).toBeTrue();
    expect(service.setStreamingPolicy).not.toHaveBeenCalled();
    expect(service.setPublicContentEnabled).not.toHaveBeenCalled();
  });

  it('keeps the previous switch state and locks controls until the response arrives', () => {
    const response = new Subject<boolean>();
    service.setPublicContentEnabled.and.returnValue(response);
    component.ngOnInit();
    component.publicContentControl.setValue(true);
    expect(service.setPublicContentEnabled).toHaveBeenCalledWith(true);
    expect(component.savedPublicContentEnabled).toBeFalse();
    expect(component.publicContentControl.value).toBeFalse();
    expect(component.publicContentControl.disabled).toBeTrue();
    expect(component.modeControl.disabled).toBeTrue();
    response.next(true);
    expect(component.savedPublicContentEnabled).toBeTrue();
    expect(component.publicContentControl.value).toBeTrue();
    expect(component.publicContentControl.enabled).toBeTrue();
    expect(component.saving).toBeFalse();
  });

  it('keeps the old switch value after failure and uses the existing alert', () => {
    service.setPublicContentEnabled.and.returnValue(throwError(() => new Error('offline')));
    component.ngOnInit();
    component.publicContentControl.setValue(true);
    expect(component.savedPublicContentEnabled).toBeFalse();
    expect(component.publicContentControl.value).toBeFalse();
    expect(component.publicContentControl.enabled).toBeTrue();
    expect(alerts.alert).toHaveBeenCalledWith(AlertKind.DANGER, jasmine.any(String));
  });

  it('changes the selected policy only after the save succeeds', () => {
    const response = new Subject<string>();
    service.setStreamingPolicy.and.returnValue(response);
    component.ngOnInit();
    component.modeControl.setValue('open');
    expect(service.setStreamingPolicy).toHaveBeenCalledWith('open');
    expect(component.savedMode).toBe('request');
    expect(component.modeControl.value).toBe('request');
    expect(component.modeControl.disabled).toBeTrue();
    response.next('open');
    expect(component.savedMode).toBe('open');
    expect(component.modeControl.value).toBe('open');
    expect(component.modeControl.enabled).toBeTrue();
  });

  it('restores access to the unchanged policy after failure', () => {
    service.setStreamingPolicy.and.returnValue(throwError(() => new Error('offline')));
    component.ngOnInit();
    component.modeControl.setValue('locked');
    expect(component.savedMode).toBe('request');
    expect(component.modeControl.value).toBe('request');
    expect(component.modeControl.enabled).toBeTrue();
  });

  it('does not send duplicate or concurrent changes', () => {
    const response = new Subject<boolean>();
    service.setPublicContentEnabled.and.returnValue(response);
    component.ngOnInit();
    component.modeControl.setValue('request');
    component.publicContentControl.setValue(false);
    expect(service.setStreamingPolicy).not.toHaveBeenCalled();
    expect(service.setPublicContentEnabled).not.toHaveBeenCalled();
    component.publicContentControl.setValue(true);
    component.publicContentControl.setValue(true);
    component.modeControl.setValue('open');
    expect(service.setPublicContentEnabled).toHaveBeenCalledTimes(1);
    expect(service.setStreamingPolicy).not.toHaveBeenCalled();
  });

  it('uses the public access value returned by the backend', () => {
    service.setPublicContentEnabled.and.returnValue(of(false));
    component.ngOnInit();
    component.publicContentControl.setValue(true);
    expect(component.savedPublicContentEnabled).toBeFalse();
    expect(component.publicContentControl.value).toBeFalse();
  });

  it('does not enable unknown settings when loading fails', () => {
    service.getStreamingPolicy.and.returnValue(throwError(() => new Error('offline')));
    component.ngOnInit();
    expect(component.savedMode).toBeNull();
    expect(component.savedPublicContentEnabled).toBeNull();
    expect(component.modeControl.disabled).toBeTrue();
    expect(component.publicContentControl.disabled).toBeTrue();
  });
});
