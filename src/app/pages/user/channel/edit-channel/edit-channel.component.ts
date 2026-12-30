import {ChangeDetectorRef, Component, DestroyRef, inject} from '@angular/core';
import {Channel, ChannelService, createAppLogger} from '@shigde/core';
import {ActivatedRoute, Router} from '@angular/router';
import {FormControl, FormGroup, FormsModule, ReactiveFormsModule, Validators} from '@angular/forms';
import {catchError, filter, Observable, of, take, tap} from 'rxjs';
import {FederativeService} from '../../../../providers/federative.service';
import {AlertKind} from '../../../../entities/alert';
import {map} from 'rxjs/operators';
import {AlertService} from '../../../../providers/alert.service';
import {unicodeMaxLength} from '../../../../validators/text-length.validator';
import {CharacterCountComponent} from '../../../../component/character-count/character-count.component';

@Component({
  selector: 'app-edit-channel',
  imports: [
    FormsModule,
    ReactiveFormsModule,
    CharacterCountComponent,
  ],
  templateUrl: './edit-channel.component.html'
})
export class EditChannelComponent {
  private readonly log = createAppLogger('EditChannelComponent');

  channelForm: FormGroup = new FormGroup({
    display_name: new FormControl('', [Validators.required, unicodeMaxLength(100), Validators.pattern(/\S/)]),
    name: new FormControl('', [Validators.minLength(4), Validators.required, Validators.maxLength(50)]),
    description: new FormControl('', [unicodeMaxLength(1000)]),
    support: new FormControl('', [unicodeMaxLength(1000)]),
    public: new FormControl(false),
    file: new FormControl('')
  });

  channel: Channel | undefined;
  domain: string = '';

  private readonly channelUuid: string;
  public isUploading = false;
  public progress = {upload: 0};
  readonly defaultBanner = 'assets/images/default-banner-2.jpg';
  selectedBanner: File | null = null;
  bannerPreview: string | null = null;
  bannerError = '';
  bannerDragActive = false;
  private dragDepth = 0;
  private readonly destroyRef = inject(DestroyRef);

  get bannerSource(): string {
    return this.bannerPreview ?? (this.channel?.banner_name ? `/static/${this.channel.banner_name}` : this.defaultBanner);
  }

  onBannerSelected(input: HTMLInputElement): void {
    if (input.files?.length) this.selectBanner(input.files);
    input.value = '';
  }

  onBannerDrag(event: DragEvent, entering: boolean): void {
    event.preventDefault();
    if (this.isUploading) return;
    this.dragDepth = Math.max(0, this.dragDepth + (entering ? 1 : -1));
    this.bannerDragActive = this.dragDepth > 0;
  }

  onBannerDragOver(event: DragEvent): void {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = this.isUploading ? 'none' : 'copy';
  }

  onBannerDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragDepth = 0;
    this.bannerDragActive = false;
    if (event.dataTransfer?.files.length) this.selectBanner(event.dataTransfer.files);
  }

  private selectBanner(files: FileList): void {
    if (this.isUploading) return;
    const file = files[0];
    if (files.length !== 1 || !['image/png', 'image/jpeg', 'image/gif'].includes(file.type)) {
      this.bannerError = 'Choose one PNG, JPEG or GIF image.';
      return;
    }
    if (!file.size || file.size > 10 * 1024 * 1024) {
      this.bannerError = 'Choose an image up to 10 MB that is not empty.';
      return;
    }
    this.clearBannerSelection();
    this.selectedBanner = file;
    this.bannerPreview = URL.createObjectURL(file);
  }

  clearBannerSelection(): void {
    if (this.bannerPreview) URL.revokeObjectURL(this.bannerPreview);
    this.bannerPreview = null;
    this.selectedBanner = null;
    this.bannerError = '';
  }


  constructor(
    private readonly channelService: ChannelService,
    private readonly router: Router,
    private readonly alert: AlertService,
    activeRoute: ActivatedRoute,
    private readonly cdr: ChangeDetectorRef,
  ) {
    this.destroyRef.onDestroy(() => this.clearBannerSelection());
    this.channelUuid = activeRoute.snapshot.params['channelUuid'];
    this.channelService.fetch(this.channelUuid).pipe(
      take(1),
      catchError(_ => this.handleError<null>('Could not load channel!', null)),
      filter((s) => s !== null)
    ).subscribe((c) => {
      this.channel = c.data;
      let split = FederativeService.splitDomainNameToJson(this.channel.name);
      this.domain = split.domain;
      this.channelForm.get('name')?.setValue(split.name);
      this.channelForm.get('display_name')?.setValue(this.channel.display_name || split.name);
      this.channelForm.get('description')?.setValue(this.channel.description);
      this.channelForm.get('support')?.setValue(this.channel.support);
      this.channelForm.get('public')?.setValue(this.channel.public);
      this.channelForm.get('name')?.disable();
      this.cdr.markForCheck();
    });
  }

  get name() {
    return this.channelForm.get('name');
  }

  get support() {
    return this.channelForm.get('support');
  }

  get description() {
    return this.channelForm.get('description');
  }

  save() {

    if (this.channelForm.valid) {
      this.isUploading = true;
      const fileBlob = this.selectedBanner;

      let channelName = FederativeService.joinDomainNameToString(this.channelForm.get('name')?.value, this.domain);
      // @ts-ignore
      const channel: Channel = {
        ...this.channel,
        name: channelName,
        display_name: this.channelForm.get('display_name')?.value.trim(),
        description: this.channelForm.get('description')?.value,
        support: this.channelForm.get('support')?.value,
        public: this.channelForm.get('public')?.value,
      };
      this.log.info('save formular', this.channelForm.get('public')?.value)
      this.channelService.save(channel, fileBlob, this.progress).pipe(
        take(1),
        tap(_ => this.alert.alert(AlertKind.SUCCESS, 'The Channel has been updated!')),
        map(_ => this.goToChannel()),
        catchError(_ => this.handleError<Channel>('Could not update channel!', channel))
      ).subscribe(() => {
        setTimeout(() => {
          this.isUploading = false; // Stop the progress indicator after a delay
          this.progress.upload = 0; // Reset for the next upload
        }, 1000); // Delay for smoother UX
      });
    }
  }

  goToChannel() {
    this.router.navigate(['/channel/' + this.channelUuid]);
  }

  private handleError<T>(msg: string, rsp: T): Observable<T> {
    this.alert.alert(AlertKind.DANGER, msg);
    return of(rsp);
  }

}
