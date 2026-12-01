import { useState } from 'react';
import axiosInstance from '../settings/axiosInstance';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, LogIn } from 'lucide-react';
import { AuthLayout } from './auth-layout';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Alert, AlertDescription } from './ui/alert';
import { Spinner } from './ui/spinner';

export default function SignIn({ setUserData }) {
    const navigate = useNavigate();
    const [loading, setLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [formData, setFormData] = useState({
        username: '',
        password: '',
    });
    const [errorMessage, setErrorMessage] = useState('');

    const handleSubmit = async (event) => {
        event.preventDefault();
        setLoading(true);
        setErrorMessage('');

        try {
            // axiosInstance already sets baseURL — use a relative path (L4).
            const response = await axiosInstance.post(
                '/en/signin',
                formData
            );
            if (response.data.checkstudent === 0) {
                setUserData([response.data.user.username, 0, 1]);
                navigate('/main');
            } else if (response.data.checkstudent === 1) {
                setUserData([response.data.user.username, 1, 1]);
                navigate('/clgmain');
            } else if (response.data.checkstudent === 2) {
                setUserData([response.data.user.username, 2, 1]);
                navigate('/hrmain');
            } else {
                setErrorMessage(
                    response.data.message || 'Login failed. Please try again.'
                );
            }
        } catch (error) {
            // Authentication failures (401) use `message`; throttling (429/503)
            // from the shared limiter uses `error`. Surface whichever the
            // server sent so users are not told to check credentials when
            // they are actually being throttled.
            setErrorMessage(
                error.response?.data?.message || error.response?.data?.error || 'Login failed. Please check your credentials.'
            );
        } finally {
            setLoading(false);
        }
    };

    const handleInputChange = (event) => {
        setFormData({
            ...formData,
            [event.target.name]: event.target.value,
        });
    };

    return (
        <AuthLayout
            title="Welcome back"
            description="Log in to explore projects, teams and opportunities."
            footer={
                <>
                    New to Schedio?{' '}
                    <Link to="/wru" className="font-medium text-primary hover:underline">
                        Create an account
                    </Link>
                    <div className="mt-2">
                        By logging in you accept our{' '}
                        <Link to="/t&c" className="underline">
                            Terms and conditions
                        </Link>
                    </div>
                </>
            }
        >
            {errorMessage && (
                <Alert variant="destructive">
                    <AlertDescription>{errorMessage}</AlertDescription>
                </Alert>
            )}
            <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-2">
                    <Label htmlFor="username">Email</Label>
                    <Input
                        id="username"
                        type="email"
                        name="username"
                        placeholder="you@example.com"
                        minLength={3}
                        value={formData.username}
                        onChange={handleInputChange}
                        required
                        autoComplete="username"
                    />
                </div>
                <div className="space-y-2">
                    <div className="flex items-center justify-between">
                        <Label htmlFor="password">Password</Label>
                        <Link to="/forgot-password" className="text-xs font-medium text-primary hover:underline">
                            Forgot password?
                        </Link>
                    </div>
                    <div className="relative">
                        <Input
                            id="password"
                            type={showPassword ? 'text' : 'password'}
                            name="password"
                            placeholder="Enter your password"
                            value={formData.password}
                            onChange={handleInputChange}
                            required
                            autoComplete="current-password"
                            className="pr-10"
                        />
                        <button
                            type="button"
                            onClick={() => setShowPassword((v) => !v)}
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                            className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-md text-muted-foreground hover:text-foreground"
                        >
                            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                    </div>
                </div>
                <Button type="submit" className="w-full rounded-full" disabled={loading}>
                    {loading ? <Spinner className="mr-2" /> : <LogIn className="h-4 w-4" />}
                    {loading ? 'Signing in…' : 'Log in'}
                    {!loading && <ArrowRight className="h-4 w-4" />}
                </Button>
            </form>
        </AuthLayout>
    );
}
