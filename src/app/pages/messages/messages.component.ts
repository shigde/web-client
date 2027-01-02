import {Component} from '@angular/core';
import {InboxListComponent} from '../../component/inbox-list/inbox-list.component';

@Component({
  selector: 'app-messages',
  imports: [InboxListComponent],
  templateUrl: './messages.component.html',
})
export class MessagesComponent {}
