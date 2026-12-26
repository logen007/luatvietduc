import type {CustomerFact} from './customer-facts';
import type {BrowserContext} from './browser-context';
export type ConversationState='queued'|'human'|'closed';
export type Attachment={id:string;name:string;url:string;size:number;mimeType:string};
export type Source={id:number;title:string;url?:string;revision?:string};
export type Message={id:string|number;role:'user'|'staff'|'assistant';body:string;internal?:boolean;created_at:string;client_key?:string;author_name?:string;author_avatar_url?:string;attachments?:Attachment[];metadata?:{kind?:string;sources?:Source[];replyTables?:ReplyTable[]}};
export type Conversation={id:string;title:string;customTitle?:boolean;state:ConversationState;version:number;jurisdiction?:string;assignedTo?:number|null;aiEnabled?:boolean;aiStartedAt?:string|null;aiMessageId?:string|number|null;restricted?:boolean;registered?:boolean;createdAt?:string;updatedAt?:string;assignedName?:string|null;info?:{facts:CustomerFact[];browser?:BrowserContext};customer?:{name:string;email:string|null;phone?:string|null;location?:string|null;avatarURL?:string;createdAt?:string|null}};
export type {PublicSession as Me} from '../identity/contracts';
export type Transcript={conversation:Conversation;messages:Message[]};
export type TransitionReceipt=Pick<Conversation,'state'|'version'>;
export type InboxRow={qualification?:'unassessed'|'low'|'needs_details'|'ready';expires_at?:string|null;id:string;title:string|null;customTitle?:boolean;state:ConversationState;version:number;registered:boolean;updated_at:string;last_role?:Message['role']};
export type InboxResult={rows:InboxRow[];counts:Record<string,number>;total:number;totalPages:number;page:number};

export type ReplyTable={start:number;end:number;rows:{header:boolean;text:string;colSpan:number;rowSpan:number}[][]};
