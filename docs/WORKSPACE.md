# Tenant Engineering Workspace

The agent workspace is persistent per tenant and stored below WORKSPACE_ROOT (default: DATA_DIR/workspaces). Tenant IDs are hashed before being used as directory names. File APIs reject absolute paths, traversal, symlinks, protected dependency/build directories and common secret files. Files are size-limited and writes use an atomic temporary-file replacement.

Available agent tools:
- workspace_list_files
- workspace_read_file
- workspace_write_file (always requires human approval)
- workspace_search
- workspace_run_check (always requires human approval)

workspace_run_check accepts only syntax, git-diff, unit, integration and full; it never accepts arbitrary shell text. Syntax and Git diff checks use fixed executables with shell=false. Test suites are disabled by default. To enable them in an isolated Preview environment, configure WORKSPACE_SANDBOX_MODE=docker and preload the configured Docker image. The runner uses --pull=never, --network=none, a read-only container root, a read/write mount limited to the current tenant workspace, dropped Linux capabilities, no-new-privileges, CPU/memory/PID limits and a sanitized environment. It does not inherit application secrets.

Do not enable Docker execution in Production without a separate security review. The Docker daemon/socket is a privileged host capability and must be isolated from customer-facing runtime workloads.
