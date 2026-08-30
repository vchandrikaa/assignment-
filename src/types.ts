export interface Experience {
  title: string;
  company?: string;
  location?: string;
  startDate?: string;
  endDate?: string;
  description?: string;
}

export interface Education {
  school: string;
  degree?: string;
  fieldOfStudy?: string;
  startDate?: string;
  endDate?: string;
}

export interface Profile {
  sourceUrl: string;
  retrievedAt: string;
  access: 'public' | 'authenticated';
  name?: string;
  headline?: string;
  location?: string;
  about?: string;
  profileImageUrl?: string;
  experience: Experience[];
  education: Education[];
  skills: string[];
  certifications: string[];
  languages: string[];
}
