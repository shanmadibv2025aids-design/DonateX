import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  Heart,
  ShieldCheck,
} from 'lucide-react';
import { z } from 'zod';
import { BrandLogo } from '@/components/common/BrandLogo';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { getDashboardPathForRole, useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { getApiErrorMessage } from '@/utils/error';

const registerFormSchema = z
  .object({
    role: z.enum(['donor', 'ngo']),
    name: z.string().trim().min(2, 'Full name must be at least 2 characters').max(100),
    email: z.string().trim().email('Enter a valid email address'),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .regex(/[A-Z]/, 'Include at least one uppercase letter')
      .regex(/[a-z]/, 'Include at least one lowercase letter')
      .regex(/[0-9]/, 'Include at least one number')
      .regex(/[^A-Za-z0-9]/, 'Include at least one special character'),
    phone: z.string().trim().max(25).optional(),
    address: z.string().trim().max(250).optional(),
    organizationName: z.string().trim().optional(),
    registrationNumber: z.string().trim().optional(),
    contactEmail: z.string().trim().optional(),
    contactPhone: z.string().trim().optional(),
    ngoAddress: z.string().trim().optional(),
    mission: z.string().trim().max(500).optional(),
    website: z.string().trim().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.role === 'ngo') {
      if (!data.organizationName || data.organizationName.length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['organizationName'],
          message: 'Organization name is required',
        });
      }
      if (!data.registrationNumber || data.registrationNumber.length < 3) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['registrationNumber'],
          message: 'Registration number is required',
        });
      }
      if (!data.contactEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.contactEmail)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['contactEmail'],
          message: 'Valid NGO contact email is required',
        });
      }
      if (!data.contactPhone || data.contactPhone.length < 7) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['contactPhone'],
          message: 'NGO contact phone is required (min 7 characters)',
        });
      }
      if (!data.ngoAddress || data.ngoAddress.length < 5) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['ngoAddress'],
          message: 'NGO address is required (min 5 characters)',
        });
      }
      if (data.website && !/^https?:\/\/.+/.test(data.website)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['website'],
          message: 'Website must start with http:// or https://',
        });
      }
    }
  });

type RegisterFormValues = z.infer<typeof registerFormSchema>;

export function RegisterPage() {
  const { user, isLoading: authLoading, register: registerAccount } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const initialRole = searchParams.get('role') === 'ngo' ? 'ngo' : 'donor';

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerFormSchema),
    defaultValues: {
      role: initialRole,
      name: '',
      email: '',
      password: '',
      phone: '',
      address: '',
      organizationName: '',
      registrationNumber: '',
      contactEmail: '',
      contactPhone: '',
      ngoAddress: '',
      mission: '',
      website: '',
    },
  });

  useEffect(() => {
    const paramRole = searchParams.get('role');
    if (paramRole === 'ngo' || paramRole === 'donor') {
      setValue('role', paramRole);
    }
  }, [searchParams, setValue]);

  const selectedRole = watch('role');
  const passwordValue = watch('password') || '';

  if (!authLoading && user) {
    return <Navigate to={getDashboardPathForRole(user.role)} replace />;
  }

  const onSubmit = async (values: RegisterFormValues) => {
    setServerError(null);
    try {
      const createdUser = await registerAccount({
        name: values.name,
        email: values.email,
        password: values.password,
        role: values.role,
        phone: values.phone || undefined,
        address: values.address || undefined,
        ngoDetails:
          values.role === 'ngo'
            ? {
                organizationName: values.organizationName || '',
                registrationNumber: values.registrationNumber || '',
                contactEmail: values.contactEmail || '',
                contactPhone: values.contactPhone || '',
                address: values.ngoAddress || '',
                mission: values.mission || undefined,
                website: values.website || undefined,
              }
            : undefined,
      });

      addToast({
        variant: 'success',
        title: 'Account created successfully',
        description:
          createdUser.role === 'ngo'
            ? 'Your NGO profile has been submitted for administrator verification.'
            : 'Welcome to DonateX. You can start listing resources right away.',
      });

      navigate(getDashboardPathForRole(createdUser.role), { replace: true });
    } catch (error) {
      const msg = getApiErrorMessage(error, 'Registration failed');
      setServerError(msg);
      addToast({ variant: 'error', title: 'Registration failed', description: msg });
    }
  };

  const passwordChecks = [
    { label: '8+ chars', ok: passwordValue.length >= 8 },
    { label: 'Uppercase', ok: /[A-Z]/.test(passwordValue) },
    { label: 'Lowercase', ok: /[a-z]/.test(passwordValue) },
    { label: 'Number', ok: /[0-9]/.test(passwordValue) },
    { label: 'Symbol', ok: /[^A-Za-z0-9]/.test(passwordValue) },
  ];

  return (
    <div className="flex min-h-screen flex-col justify-center bg-slate-50 px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-2xl">
        <div className="mb-8 flex justify-center">
          <Link to="/">
            <BrandLogo />
          </Link>
        </div>

        <Card className="border-slate-200/90 shadow-md">
          <CardHeader>
            <CardTitle className="text-2xl font-bold text-navy-900">
              Create your DonateX account
            </CardTitle>
            <CardDescription>
              Join as a resource donor or register a verified NGO receiver organization
            </CardDescription>
          </CardHeader>

          <CardContent>
            {serverError ? (
              <div
                role="alert"
                className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
              >
                {serverError}
              </div>
            ) : null}

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
              {/* Role Selection */}
              <div className="space-y-2">
                <Label>Account Role</Label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setValue('role', 'donor')}
                    className={`flex items-center gap-3 rounded-xl border p-4 text-left transition-all ${
                      selectedRole === 'donor'
                        ? 'border-emerald-600 bg-emerald-50/70 ring-1 ring-emerald-600'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div
                      className={`flex h-10 w-10 items-center justify-center rounded-lg ${
                        selectedRole === 'donor'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      <Heart className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-navy-900">Donor</p>
                      <p className="text-xs text-slate-500">Donate essential items</p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setValue('role', 'ngo')}
                    className={`flex items-center gap-3 rounded-xl border p-4 text-left transition-all ${
                      selectedRole === 'ngo'
                        ? 'border-emerald-600 bg-emerald-50/70 ring-1 ring-emerald-600'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div
                      className={`flex h-10 w-10 items-center justify-center rounded-lg ${
                        selectedRole === 'ngo'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      <Building2 className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-navy-900">NGO / Receiver</p>
                      <p className="text-xs text-slate-500">Request & distribute stock</p>
                    </div>
                  </button>
                </div>
              </div>

              {/* Account Credentials */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="name">Full Name</Label>
                  <Input id="name" placeholder="Alex Morgan" {...register('name')} />
                  {errors.name ? (
                    <p className="text-xs text-red-600">{errors.name.message}</p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="email">Email Address</Label>
                  <Input
                    id="email"
                    type="email"
                    placeholder="alex@example.org"
                    {...register('email')}
                  />
                  {errors.email ? (
                    <p className="text-xs text-red-600">{errors.email.message}</p>
                  ) : null}
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="password">Password</Label>
                  <div className="relative">
                    <Input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      placeholder="Create a strong password"
                      className="pr-10"
                      {...register('password')}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-2.5 top-2 rounded p-1 text-slate-400 hover:text-slate-700"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {passwordChecks.map((check) => (
                      <span
                        key={check.label}
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs ${
                          check.ok
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        {check.label}
                      </span>
                    ))}
                  </div>
                  {errors.password ? (
                    <p className="text-xs text-red-600">{errors.password.message}</p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="phone">Phone (Optional)</Label>
                  <Input id="phone" placeholder="+1 555 0140" {...register('phone')} />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="address">Address / City (Optional)</Label>
                  <Input id="address" placeholder="120 Main St, Austin, TX" {...register('address')} />
                </div>
              </div>

              {/* Dynamic NGO Registration Section */}
              {selectedRole === 'ngo' ? (
                <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/80 p-5">
                  <div>
                    <h3 className="text-sm font-semibold text-navy-900">
                      NGO Verification Details
                    </h3>
                    <p className="text-xs text-slate-600">
                      Submitted NGO profiles start as Pending until reviewed by a platform
                      administrator.
                    </p>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="organizationName">Organization Name</Label>
                      <Input
                        id="organizationName"
                        placeholder="Hope Relief Foundation"
                        {...register('organizationName')}
                      />
                      {errors.organizationName ? (
                        <p className="text-xs text-red-600">{errors.organizationName.message}</p>
                      ) : null}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="registrationNumber">Registration Number</Label>
                      <Input
                        id="registrationNumber"
                        placeholder="NGO-2026-8841"
                        {...register('registrationNumber')}
                      />
                      {errors.registrationNumber ? (
                        <p className="text-xs text-red-600">{errors.registrationNumber.message}</p>
                      ) : null}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="contactEmail">Organization Email</Label>
                      <Input
                        id="contactEmail"
                        type="email"
                        placeholder="contact@hoperelief.org"
                        {...register('contactEmail')}
                      />
                      {errors.contactEmail ? (
                        <p className="text-xs text-red-600">{errors.contactEmail.message}</p>
                      ) : null}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="contactPhone">Organization Phone</Label>
                      <Input
                        id="contactPhone"
                        placeholder="+1 555 0199"
                        {...register('contactPhone')}
                      />
                      {errors.contactPhone ? (
                        <p className="text-xs text-red-600">{errors.contactPhone.message}</p>
                      ) : null}
                    </div>

                    <div className="space-y-1.5 sm:col-span-2">
                      <Label htmlFor="ngoAddress">Registered Office Address</Label>
                      <Input
                        id="ngoAddress"
                        placeholder="450 Relief Blvd, Suite 200"
                        {...register('ngoAddress')}
                      />
                      {errors.ngoAddress ? (
                        <p className="text-xs text-red-600">{errors.ngoAddress.message}</p>
                      ) : null}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="website">Website (Optional)</Label>
                      <Input
                        id="website"
                        placeholder="https://hoperelief.org"
                        {...register('website')}
                      />
                      {errors.website ? (
                        <p className="text-xs text-red-600">{errors.website.message}</p>
                      ) : null}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="mission">Mission Focus (Optional)</Label>
                      <Input
                        id="mission"
                        placeholder="Community food & medical relief"
                        {...register('mission')}
                      />
                    </div>
                  </div>
                </div>
              ) : null}

              <Button
                type="submit"
                variant="emerald"
                size="lg"
                className="w-full"
                disabled={isSubmitting}
              >
                {isSubmitting ? 'Creating account...' : 'Create DonateX Account'}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>

            <div className="mt-5 flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-600">
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>
                Administrator accounts cannot be self-registered and are provisioned strictly via
                controlled governance.
              </span>
            </div>

            <p className="mt-6 text-center text-sm text-slate-600">
              Already registered?{' '}
              <Link to="/login" className="font-semibold text-emerald-700 hover:underline">
                Sign in here
              </Link>
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
