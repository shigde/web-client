import {Component, DestroyRef, OnInit, inject} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {FormControl, ReactiveFormsModule} from '@angular/forms';
import {RouterLink} from '@angular/router';
import {UserService} from '@shigde/core';
import {AlertService} from '../../../providers/alert.service';
import {AlertKind} from '../../../entities/alert';

type Mode = 'request' | 'open' | 'locked';

@Component({
  selector: 'app-admin-streaming-settings',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './streaming-settings.component.html'
})
export class StreamingSettingsComponent implements OnInit {
  private readonly alerts = inject(AlertService);
  private readonly service = inject(UserService);
  private readonly destroyRef = inject(DestroyRef);
  readonly modeControl = new FormControl<Mode>({value: 'request', disabled: true}, {nonNullable: true});
  readonly publicContentControl = new FormControl({value: true, disabled: true}, {nonNullable: true});
  savedMode: Mode | null = null;
  savedPublicContentEnabled: boolean | null = null;
  loading = true;
  saving = false;
  savingTarget: 'public' | 'mode' | null = null;
  error = '';
  message = '';

  constructor() {
    this.modeControl.valueChanges.pipe(takeUntilDestroyed()).subscribe(mode => this.changeMode(mode));
    this.publicContentControl.valueChanges.pipe(takeUntilDestroyed()).subscribe(enabled => this.changePublicContent(enabled));
  }

  ngOnInit(): void {
    this.service.getStreamingPolicy().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: policy => {
        this.savedMode = policy.mode;
        this.savedPublicContentEnabled = policy.publicContentEnabled;
        this.modeControl.setValue(policy.mode, {emitEvent: false});
        this.publicContentControl.setValue(policy.publicContentEnabled, {emitEvent: false});
        this.loading = false;
        this.finishSaving();
      },
      error: () => {
        this.error = 'Streaming policy could not be loaded.';
        this.loading = false;
        void this.alerts.alert(AlertKind.DANGER, this.error);
      }
    });
  }

  private changeMode(mode: Mode): void {
    if (this.savedMode !== null) this.modeControl.setValue(this.savedMode, {emitEvent: false});
    if (this.saving || this.savedMode === null || mode === this.savedMode) return;
    this.startSaving('mode');
    this.service.setStreamingPolicy(mode).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.savedMode = mode;
        this.modeControl.setValue(mode, {emitEvent: false});
        this.message = 'Streaming policy saved.';
        this.finishSaving();
        void this.alerts.alert(AlertKind.SUCCESS, this.message);
      },
      error: () => this.saveFailed('Streaming policy could not be saved.')
    });
  }

  private changePublicContent(enabled: boolean): void {
    if (this.savedPublicContentEnabled !== null) this.publicContentControl.setValue(this.savedPublicContentEnabled, {emitEvent: false});
    if (this.saving || this.savedPublicContentEnabled === null || enabled === this.savedPublicContentEnabled) return;
    this.startSaving('public');
    this.service.setPublicContentEnabled(enabled).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: saved => {
        this.savedPublicContentEnabled = saved;
        this.publicContentControl.setValue(saved, {emitEvent: false});
        this.message = saved
          ? 'Public access enabled. Existing content remains private; new streams can be public.'
          : 'Public access disabled. Streams and replays are private; published replays remain published for logged-in users. The dashboard requires login.';
        this.finishSaving();
        void this.alerts.alert(AlertKind.SUCCESS, this.message);
      },
      error: () => this.saveFailed('Public access setting could not be saved.')
    });
  }

  private startSaving(target: 'public' | 'mode'): void {
    this.saving = true;
    this.savingTarget = target;
    this.error = '';
    this.message = '';
    this.modeControl.disable({emitEvent: false});
    this.publicContentControl.disable({emitEvent: false});
  }

  private finishSaving(): void {
    this.saving = false;
    this.savingTarget = null;
    if (this.savedMode !== null) this.modeControl.enable({emitEvent: false});
    if (this.savedPublicContentEnabled !== null) this.publicContentControl.enable({emitEvent: false});
  }

  private saveFailed(message: string): void {
    this.error = message;
    this.finishSaving();
    void this.alerts.alert(AlertKind.DANGER, this.error);
  }
}
