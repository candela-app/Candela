import { IsEmail, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { Trim } from '../common/trim.decorator';

export const CONTACT_TOPICS = {
  patient: 'Patient or family',
  doctor: 'Doctor',
  hospital: 'Hospital or clinic',
  problem: 'Something is not working',
  other: 'Something else',
} as const;

export type ContactTopic = keyof typeof CONTACT_TOPICS;

export class ContactMessageDto {
  @Trim()
  @IsString()
  @MinLength(1, { message: 'Enter your name' })
  @MaxLength(100, { message: 'Name must be 100 characters or fewer' })
  name: string;

  @Trim()
  @IsEmail({}, { message: 'Enter a valid email address' })
  @MaxLength(254)
  email: string;

  @IsIn(Object.keys(CONTACT_TOPICS), { message: 'Choose what your message is about' })
  topic: ContactTopic;

  @Trim()
  @IsString()
  @MinLength(10, { message: 'Write at least 10 characters so we can help' })
  @MaxLength(3000, { message: 'Message must be 3000 characters or fewer' })
  message: string;

  /** Hidden from people. Only automated form fillers complete it. */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  website?: string;
}
